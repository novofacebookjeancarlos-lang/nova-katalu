import type { SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { createStorefrontPix, recoverStorefrontPix, readMerchantPayment, confirmMerchantPayment, mpMode, type PurchaseRecord } from "./mercadopago.server";
import { cardChallenge } from "./card-contract";
import { cardMerchant } from "./embedded-card.server";
import { pendingPixDisplay, type PixDocument } from "./pix-contract";
import { mapMercadoPagoPaymentStatus } from "./webhook-security.server";
import { requirePublicRateLimit, PublicRateLimitExceeded } from "./rate.server";

const headers={"Cache-Control":"no-store"};
const json=(body:unknown,status=200)=>Response.json(body,{status,headers});
const pending=()=>json({message:"Pagamento em preparação ou conciliação. Não repita a cobrança."},409);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
async function merchant(db:SupabaseClient,storeId:string) {
  const {data,error}=await db.from("commerce_connections").select("provider_user_id")
    .eq("store_id",storeId).eq("provider","mercadopago").eq("environment",mpMode()).maybeSingle();
  if(error||!data?.provider_user_id)throw new Error("Conta indisponível.");
  return String(data.provider_user_id);
}
export async function startEmbeddedPix(db:SupabaseClient,order:PurchaseRecord,document:PixDocument) {
  const {data:claimed,error}=await db.rpc("claim_storefront_pix",{shop:order.store_id,order_ref:order.id});
  if(error)throw error;
  if(claimed!==true)return pending();
  const pix=await createStorefrontPix(order,document,await merchant(db,order.store_id));
  const {data:saved,error:saveError}=await db.from("storefront_payment_attempts")
    .update({pix_payment_id:pix.paymentId,pix_display:pix})
    .eq("order_id",order.id).eq("store_id",order.store_id).eq("payment_mode","pix")
    .is("pix_payment_id",null).select("order_id").maybeSingle();
  if(saveError)throw saveError;
  if(!saved)return pending();
  return json({orderId:order.id,pix,totalCents:order.total_cents});
}

/** The random checkout request key is a bearer capability, never a query parameter.
 * Only the order's minimal payment state and its own QR are returned. */
export async function embeddedPixStatus(db:SupabaseClient,request:Request) {
  const slug=new URL(request.url).searchParams.get("slug")??"";
  const key=request.headers.get("x-checkout-key")??"";
  if(!/^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])$/.test(slug)||!uuid.test(key))
    return json({message:"Pedido indisponível."},404);
  try {
    // Separate digest namespace, existing quote budget (30 requests/10 minutes).
    await requirePublicRateLimit(db,request,"pix-status:"+slug,"quote");
    const {data:store,error:storeError}=await db.from("stores").select("id").eq("slug",slug).maybeSingle();
    if(storeError||!store)return json({message:"Pedido indisponível."},404);
    const {data:order,error}=await db.from("orders")
      .select("id,store_id,total_cents,payment_status,fulfillment_status")
      .eq("store_id",store.id).eq("request_id",key).eq("channel","online").maybeSingle();
    if(error||!order)return json({message:"Pedido indisponível."},404);
    const {data:attempt,error:attemptError}=await db.from("storefront_payment_attempts")
      .select("payment_mode,pix_payment_id,pix_display,card_payment_id,creation_started_at")
      .eq("store_id",store.id).eq("order_id",order.id).maybeSingle();
    if(attemptError||!attempt||!["pix","card"].includes(attempt.payment_mode))return json({message:"Pedido indisponível."},404);
    const method=attempt.payment_mode==="card"?"card":"pix";
    const result={orderId:order.id,totalCents:Number(order.total_cents),method};
    const state=()=>json({...result,status:order.payment_status,needsReview:order.fulfillment_status==="blocked"});
    if(order.payment_status!=="pending")return state();
    if(!attempt.creation_started_at)return json({...result,status:"preparing"});
    // Read-only reconciliation supplements the signed webhook. No second POST.
    const merchantId=await merchant(db,store.id);
    const purchase={...order,total_cents:Number(order.total_cents)};
    const paymentId=method==="card"?attempt.card_payment_id:attempt.pix_payment_id;
    const payment=paymentId
      ? await readMerchantPayment(store.id,paymentId)
      : Date.now()-Date.parse(attempt.creation_started_at)>30_000
        ? await recoverStorefrontPix(purchase,merchantId,method) : null;
    if(!payment)return json({...result,status:"preparing"});
    if(method==="card"&&!["credit_card","debit_card","prepaid_card"].includes(payment.payment_type_id??""))throw Error("Pagamento incompatível.");
    if(method==="pix"&&payment.payment_method_id!=="pix")throw Error("Pagamento incompatível.");
    const cents=confirmMerchantPayment(payment,purchase,merchantId,mpMode());
    const outcome=mapMercadoPagoPaymentStatus(payment.status);
    const id=String(payment.id);
    if(method==="card"&&!paymentId){
      const {error:saveError}=await db.from("storefront_payment_attempts").update({card_payment_id:id}).eq("order_id",order.id).eq("store_id",store.id).eq("payment_mode","card").is("card_payment_id",null);
      if(saveError)throw saveError;
    }
    if(outcome!=="pending"){
      const eventKey="mp:"+createHash("sha256").update([id,payment.status,payment.date_last_updated??"",String(payment.transaction_amount)].join("|")).digest("hex");
      const {data:recorded,error:recordError}=await db.rpc("record_storefront_payment",{
        shop:store.id,order_ref:order.id,payment_key:id,amount:cents,outcome,event_key:eventKey,
      });
      if(recordError||typeof recorded!=="string")throw new Error("Conciliação indisponível.");
      const {data:current,error:currentError}=await db.from("orders").select("payment_status,fulfillment_status")
        .eq("store_id",store.id).eq("id",order.id).single();
      if(currentError||!current)throw new Error("Estado indisponível.");
      return json({...result,status:current.payment_status,needsReview:current.fulfillment_status==="blocked"});
    }
    if(method==="card"){
      const card=await cardMerchant(db,store.id);
      return json({...result,status:"pending",challenge:cardChallenge(payment),publicKey:card?.publicKey});
    }
    let pix=attempt.pix_display;
    if(!pix){
      pix=pendingPixDisplay(payment);
      const {error:saveError}=await db.from("storefront_payment_attempts").update({pix_payment_id:id,pix_display:pix})
        .eq("order_id",order.id).eq("store_id",store.id).eq("payment_mode","pix").is("pix_payment_id",null);
      if(saveError)throw saveError;
    }
    return json({...result,status:"pending",pix});
  } catch(error) {
    if(error instanceof PublicRateLimitExceeded)return json({message:"Aguarde para consultar novamente."},429);
    return json({message:"Não foi possível consultar o pagamento agora."},503);
  }
}
