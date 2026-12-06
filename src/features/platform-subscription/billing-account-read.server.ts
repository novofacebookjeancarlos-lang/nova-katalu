/** Compatibility projection for the existing billing dashboard. All prices,
 * plan entitlements and quotas come exclusively from canonical SQL RPCs.
 * No personalized pricing, environment price or contract-status fallback. */
import {publicDb} from "../../lib/supabase";
import {adminDb,asaasEnvironment} from "../../lib/asaas.server";
import {assertBillingEnvironment,assertCanonicalLifecycle} from "./billing-environment.server";
import {accountContext} from "./billing-durable-queue.server.ts";
import {findRenewalInvoice,type BillingOverview,type PlanOption} from "./plan-account";
import {listSubscriptionInvoices} from "./subscription-invoices.server.ts";
import {loadPixPayment} from "../commercial-core/pix-payment.server";

type Offer={code:string;name:string;mode:string;monthlyUnitCents:number|null;state:string};
type Rights={allowed:boolean;source?:string;mode?:string;limits?:{products?:number;photos_per_product?:number};
 productsUsed?:number;activeUntilExclusive?:string|null;nextDueOn?:string|null};
const reply=(status:number,data:object)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
const planOptions=(raw:unknown):PlanOption[]=>{
 if(!Array.isArray(raw))throw Error("COMMERCIAL_CATALOG_INVALID");
 const items=raw as Offer[];
 return (["catalog","storefront"] as const).map(mode=>{
  const code="plan."+mode+".base";
  const current=items.find(item=>item.code===code);
  return {
   id:mode,title:mode==="catalog"?"Catálogo":"Loja Virtual",
   detail:mode==="catalog"?"Vendas por WhatsApp":"Checkout da loja virtual",
   monthlyCents:current?.state==="available"&&Number.isSafeInteger(current.monthlyUnitCents)?
    current.monthlyUnitCents:null,
   available:current?.state==="available"&&Number.isSafeInteger(current.monthlyUnitCents),
   features:mode==="catalog"?["100 produtos","5 fotos por produto","Pedidos por WhatsApp"]:
    ["100 produtos","5 fotos por produto","Checkout e entregas"],
  };
 });
};
async function offers(){
 const {data,error}=await adminDb().rpc("commercial_catalog",{shop:null});
 if(error)throw error;
 return planOptions(data);
}
export async function publicBillingPlans(){
 try{return reply(200,{plans:await offers(),personalized:false,trialAvailable:false});}
 catch{return reply(503,{message:"Catálogo comercial indisponível."});}
}
export async function readBillingAccount(request:Request){
 const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
 if(!token)return reply(401,{message:"Entre na sua conta."});
 try{
  const db=adminDb(),env=asaasEnvironment();
  await assertBillingEnvironment(db,env);
  const {data:auth,error:authError}=await db.auth.getUser(token);
  if(authError||!auth.user?.email_confirmed_at)return reply(401,{message:"Confirme seu e-mail."});
  const scoped=publicDb(token);
  if(!scoped)return reply(503,{message:"Banco indisponível."});
  const guard=await scoped.rpc("control_account_allowed");
  if(guard.error||guard.data!==true)return reply(403,{message:"Acesso bloqueado."});
  const plans=await offers();
  const {data:store,error:storeError}=await db.from("stores").select("id,slug,sales_mode,onboarding_step")
   .eq("owner_id",auth.user.id).limit(1).maybeSingle();
  if(storeError)throw storeError;
  if(!store)return reply(200,{
   store:null,subscription:null,pendingCharge:null,charges:[],plans,sandbox:env==="sandbox",
  } satisfies BillingOverview);
  if(new URL(request.url).searchParams.get("canonical")==="1"){
   await assertCanonicalLifecycle(db);
   const account=await accountContext(db,env,false);
   const {data,error}=await db.rpc("billing_merchant_snapshot",{p_store:store.id,p_actor:auth.user.id,p_environment:env,p_account:account});
   if(error||!data)return reply(503,{message:"Financeiro em conciliação."});
   return reply(200,{store:{id:store.id,slug:store.slug},finance:data,sandbox:env==="sandbox"});
  }
  const [{data:sub,error:subError},{data:state,error:stateError}]=await Promise.all([
   db.from("subscriptions").select("id,status,paid_until,monthly_cents,provider_id,customer_ref,provider_environment")
    .eq("store_id",store.id).eq("kind","plan").maybeSingle(),
   db.rpc("commercial_access_snapshot",{shop:store.id,actor:auth.user.id}),
  ]);
  if(subError||stateError)throw Error("COMMERCIAL_AUTHORITY_UNAVAILABLE");
  const rights=(state??{}) as Rights;
  const params=new URL(request.url).searchParams;
  const payment=params.get("payment");
  if(payment!==null){
   if(!/^pay_[a-zA-Z0-9_]+$/.test(payment))return reply(400,{message:"Cobrança inválida."});
   if(!sub)return reply(200,{status:"pending"});
   const {data,error}=await db.from("billing_charges").select("status")
    .eq("store_id",store.id).eq("entitlement_id",sub.id)
    .eq("provider_payment_id",payment).maybeSingle();
   if(error)throw error;
   return reply(200,{status:data?.status??"pending"});
  }
  if(params.get("invoice")==="1"){
   if(!sub?.provider_id)return reply(200,{pix:null,message:"Aguardando a assinatura consolidada pelo Asaas."});
   const open=findRenewalInvoice(await listSubscriptionInvoices(sub.provider_id,sub.customer_ref));
   return reply(200,{pix:open?await loadPixPayment(open.id,sub.provider_id,sub.monthly_cents):null});
  }
  const [history,unpaid]=sub?await Promise.all([
   db.from("billing_charges").select("due_on,status,amount_cents").eq("store_id",store.id)
    .eq("entitlement_id",sub.id).order("due_on",{ascending:false}).limit(12),
   db.from("billing_charges").select("due_on,status,amount_cents").eq("store_id",store.id)
    .eq("entitlement_id",sub.id).in("status",["pending","late"])
    .order("due_on",{ascending:true}).limit(1),
  ]):[{data:[],error:null},{data:[],error:null}];
  if(history.error||unpaid.error)throw Error("COMMERCIAL_CHARGES_UNAVAILABLE");
  const terms=rights.allowed&&rights.limits?.products&&rights.limits?.photos_per_product&&rights.mode?
   {mode:rights.mode==="storefront"?"storefront" as const:"catalog" as const,
    products:rights.limits.products,photos:rights.limits.photos_per_product,
    monthlyCents:sub?.monthly_cents??0}:null;
  const overview:BillingOverview={
   store:{id:store.id,slug:store.slug,mode:store.sales_mode==="storefront"?"storefront":"catalog",
    onboardingStep:store.onboarding_step},
   subscription:sub?{
    status:sub.status as "pending"|"active"|"late"|"suspended"|"canceled",
    paidUntil:sub.paid_until,monthlyCents:sub.monthly_cents,
    hasProvider:!!sub.provider_id,environmentMismatch:sub.provider_environment!==env,
   }:null,
   pendingCharge:unpaid.data?.[0]?{dueOn:unpaid.data[0].due_on,
    status:unpaid.data[0].status as "pending"|"late",amountCents:unpaid.data[0].amount_cents}:null,
   charges:(history.data??[]).map(c=>({
    dueOn:c.due_on,status:c.status as "pending"|"late"|"paid"|"reversed"|"canceled",
    amountCents:c.amount_cents,
   })),
   plans,sandbox:env==="sandbox",
   personalized:{
    accessState:rights.source??"unavailable",terms,scheduled:null,trial:null,
    trialAvailable:false,canSelect:!sub,
    usage:{products:rights.productsUsed??0,photos:0},
   },
  };
  return reply(200,overview);
 }catch{
  return reply(503,{message:"Não foi possível consultar o contrato comercial."});
 }
}
