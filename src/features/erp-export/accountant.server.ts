import {timingSafeEqual} from "node:crypto";
import {z} from "zod";
import {adminDb} from "../../lib/asaas.server.ts";
import {reportTable,reportCsv} from "./export-format.ts";
import {accountantSignature,validAccountantLink,monthlySummary} from "./accountant-policy.ts";
const reply=(status:number,data:object)=>Response.json(data,{status,headers:{"Cache-Control":"private,no-store","Referrer-Policy":"no-referrer"}});
const enabled=()=>process.env.KATALU_ERP_EXPORT_ENABLED==="true"&&process.env.KATALU_ACCOUNTANT_EMAIL_ENABLED==="true";
const schema=z.discriminatedUnion("op",[z.object({op:z.literal("save"),email:z.string().email().max(254),includePeople:z.boolean(),consent:z.literal(true)}),z.object({op:z.literal("revoke"),confirm:z.literal(true)})]);
export async function accountantAccount(request:Request){
 try{
  const bearer=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];if(!bearer)return reply(401,{message:"Entre na conta."});
  const db=adminDb();const {data:auth,error}=await db.auth.getUser(bearer);
  if(error||!auth.user?.email_confirmed_at)return reply(401,{message:"Entre na conta."});
  const {data:shop,error:shopError}=await db.from("stores").select("id").eq("owner_id",auth.user.id).maybeSingle();
  if(shopError||!shop)return reply(403,{message:"Loja indisponível."});
  const {data:allowed,error:accessError}=await db.rpc("upgrade_entitlement_allowed",{shop:shop.id,requested_kind:"erp_export"});
  if(accessError)throw accessError;
  const available=allowed===true&&enabled();
  if(request.method==="POST"){
   const reader=request.body?.getReader();if(!reader)return reply(400,{message:"Solicitação inválida."});
   let size=0;const chunks:Uint8Array[]=[];for(;;){const p=await reader.read();if(p.done)break;size+=p.value.length;if(size>2048){await reader.cancel();return reply(413,{message:"Solicitação inválida."});}chunks.push(p.value);}
   const result=schema.safeParse(JSON.parse(Buffer.concat(chunks).toString("utf8")));if(!result.success)return reply(400,{message:"Informe consentimento e endereço válidos."});
   const v=result.data;if(v.op==="save"&&!available)return reply(403,{message:"Envio mensal indisponível."});
   const {error}=await db.rpc("erp_accountant_consent",{shop:shop.id,actor:auth.user.id,email:v.op==="save"?v.email:"",people:v.op==="save"?v.includePeople:false,enabled_now:v.op==="save"});
   if(error)throw error;
  }
  const {data:settings,error:settingsError}=await db.from("erp_accountant_settings").select("recipient,include_people,enabled,consent_at").eq("store_id",shop.id).maybeSingle();
  if(settingsError)throw settingsError;
  const {data:reports,error:reportsError}=await db.from("erp_monthly_reports").select("period,sent_at,expires_at,attempts").eq("store_id",shop.id).order("period",{ascending:false}).limit(6);
  if(reportsError)throw reportsError;
  return reply(200,{available,settings,reports});
 }catch{return reply(503,{message:"Não foi possível consultar o envio mensal."});}
}
export async function accountantDownload(request:Request){
 const notFound=()=>new Response(null,{status:404,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex"}});
 if(!enabled())return notFound();
 try{
  const url=new URL(request.url),id=url.searchParams.get("accountant_report")??"",sig=url.searchParams.get("sig")??"",kind=url.searchParams.get("kind");
  if(url.hostname!=="kataluu.com.br"||!(kind==="finance"||kind==="orders")||!validAccountantLink(id,sig,process.env.ACCOUNTANT_LINK_SECRET??""))return notFound();
  const db=adminDb();const {data,error}=await db.rpc("erp_monthly_download",{report_id:id,report_kind:kind});
  if(error||!data)return notFound();
  const {data:row,error:readError}=await db.from("erp_monthly_reports").select("include_people").eq("id",id).maybeSingle();
  if(readError||!row)return notFound();
  return new Response(reportCsv(reportTable(kind,data.rows,row.include_people)),{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="katalu-contador-'+kind+'-'+data.from+'.csv"',"Cache-Control":"private,no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex"}});
 }catch{return notFound();}
}
export async function accountantJob(request:Request){
 const expected=Buffer.from(process.env.ACCOUNTANT_JOB_TOKEN??""),given=Buffer.from(request.headers.get("x-accountant-job-token")??"");
 if(expected.length<24||expected.length!==given.length||!timingSafeEqual(expected,given))return reply(401,{message:"Não autorizado."});
 if(!enabled())return reply(503,{message:"Envio mensal desativado."});
 const key=process.env.KATALU_RESEND_API_KEY,from=process.env.KATALU_TRANSACTIONAL_FROM,secret=process.env.ACCOUNTANT_LINK_SECRET??"";
 if(!key||!from||secret.length<32)return reply(503,{message:"E-mail ainda não configurado."});
 // UTC offset via IANA, no delivery outside 02:00–05:59 Brasília.
 const hour=Number(new Intl.DateTimeFormat("en-GB",{timeZone:"America/Sao_Paulo",hour:"2-digit",hourCycle:"h23"}).format(new Date()));
 if(hour<2||hour>=6)return reply(200,{ok:true,outsideWindow:true});
 try{
  const db=adminDb();const call=async(name:string,args:object={})=>{const {data,error}=await db.rpc(name,args);if(error)throw error;return data;};
  await call("erp_monthly_cleanup");await call("erp_prepare_monthly",{batch_size:5});
  let sent=0,failed=0;
  for(let i=0;i<5;i++){
   const item=await call("erp_claim_monthly");if(!item)break;
   try{
    // Recheck consent immediately before dispatch; links also recheck on every download.
    if(!await call("erp_monthly_download",{report_id:item.id,report_kind:"finance"}))continue;
    const sig=accountantSignature(item.id,secret);
    const link=(kind:string)=>"https://kataluu.com.br/api/billing/account?accountant_report="+item.id+"&sig="+sig+"&kind="+kind;
    const summary=monthlySummary(item.finance.rows),money=(v:number)=>(v/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
    const response=await fetch("https://api.resend.com/emails",{method:"POST",redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"katalu-accountant/"+item.id},body:JSON.stringify({from,to:[item.recipient],subject:"Katálu | Relatório mensal "+item.period.slice(0,7),text:"Relatório gerencial autorizado pelo lojista.\nVendas: "+money(summary.sales)+"\nEstornos: "+money(summary.refunds)+"\nDespesas: "+money(summary.expenses)+"\nResultado gerencial: "+money(summary.net)+"\nFinanceiro: "+link("finance")+"\nPedidos: "+link("orders")+"\nOs links expiram em até 7 dias e podem ser revogados pelo lojista. Não são documentos fiscais."})});
    if(!response.ok){failed++;continue;}
    const result=await response.json() as {id?:string};if(!result.id){failed++;continue;}
    const {error}=await db.from("erp_monthly_reports").update({sent_at:new Date().toISOString(),provider_id:result.id}).eq("id",item.id).is("sent_at",null);
    if(error)throw error;sent++;
   }catch{failed++;}
  }
  return reply(failed?503:200,{sent,failed});
 }catch{return reply(503,{message:"Envio mensal em conciliação."});}
}
