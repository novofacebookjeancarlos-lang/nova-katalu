import {createHash} from "node:crypto";
import type {SupabaseClient} from "@supabase/supabase-js";
import {readBoundedJson,RequestBodyTooLarge} from "../../lib/bounded-json.server";
import {validateMercadoPagoWebhook,mapMercadoPagoPaymentStatus} from "./webhook-security.server";
import {mpMode,mpRequest,readMerchantPayment,confirmMerchantPayment,
  recoverStorefrontPreference,type MercadoPagoPayment,type PurchaseRecord} from "./mercadopago.server";
import {verifyPaymentProof,type AttemptEvidence,type MerchantOrderEvidence} from "./payment-proof";

const reply=(status:number)=>new Response(null,{status,headers:{"Cache-Control":"no-store"}});
type Notification={type?:unknown;user_id?:unknown;data?:{id?:unknown}};
/** Temporary legacy admission while new durable schema is not installed.
 * Never ACK prior to confirmed settlement; no fallback from failed durable enqueue.
 * Obsolete after migration/backlog drain, remove only after coordinator approval. */
export async function receiveLegacyMercadoPagoWebhook(db:SupabaseClient,request:Request):Promise<Response>{
  const url=new URL(request.url);
  const signature=request.headers.get("x-signature"),requestId=request.headers.get("x-request-id");
  if(!signature||!requestId)return reply(401);
  let body:Notification;
  try{body=(await readBoundedJson(request)??{}) as Notification;}
  catch(error){return reply(error instanceof RequestBodyTooLarge?413:400);}
  const queryId=url.searchParams.get("data.id");
  if(queryId&&body.data?.id!=null&&String(body.data.id)!==queryId)return reply(400);
  const id=String(queryId??body.data?.id??"");
  const topic=String(url.searchParams.get("type")??body.type??"");
  if(!validateMercadoPagoWebhook(signature,requestId,id,process.env.MP_WEBHOOK_SECRET))
    return reply(401);
  // Topic is not signed; never discard a valid signed payment by this hint.
  void topic;
  if(!/^\d{1,24}$/.test(id)||!/^\d{1,24}$/.test(String(body.user_id??"")))return reply(400);
  try{
    const environment=mpMode(),merchantId=String(body.user_id);
    const {data:conns,error:connError}=await db.from("commerce_connections")
      .select("store_id,provider_user_id").eq("provider","mercadopago")
      .eq("provider_user_id",merchantId).eq("environment",environment).limit(2);
    if(connError||conns?.length!==1)return reply(503);
    const storeId=conns[0].store_id;
    const payment=await readMerchantPayment(storeId,id);
    if(String(payment.id)!==id||String(payment.collector_id)!==merchantId)return reply(503);
    const orderId=String(payment.external_reference??"");
    if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(orderId))return reply(503);
    const {data:order,error:orderError}=await db.from("orders")
      .select("id,store_id,total_cents,shipping_cents,discount_cents,buyer_email,items")
      .eq("id",orderId).eq("store_id",storeId).eq("channel","online").maybeSingle();
    if(orderError||!order)return reply(503);
    const {data:attempt,error:attemptError}=await db.from("storefront_payment_attempts")
      .select("payment_mode,preference_id,pix_payment_id,card_payment_id,creation_started_at")
      .eq("store_id",storeId).eq("order_id",orderId).maybeSingle();
    if(attemptError||!attempt)return reply(503);
    const purchase:PurchaseRecord={
      ...order,store_slug:"",total_cents:Number(order.total_cents),
      shipping_cents:Number(order.shipping_cents),discount_cents:Number(order.discount_cents),
    };
    const cents=confirmMerchantPayment(payment,purchase,merchantId,environment);
    const evidence:AttemptEvidence={...attempt,merchant_user_id:merchantId,provider_environment:environment};
    let merchantOrder:MerchantOrderEvidence|null=null;
    if(evidence.payment_mode==="pro"){
      if(!evidence.preference_id){
        // Recover by uniquely verified provider preference, never by timestamp alone.
        const {data:store}=await db.from("stores").select("slug").eq("id",storeId).maybeSingle();
        if(!store)return reply(503);
        const recovered=await recoverStorefrontPreference({...purchase,store_slug:store.slug},merchantId);
        if(!recovered)return reply(503);
        const {data:saved,error:saveError}=await db.from("storefront_payment_attempts")
          .update({preference_id:recovered.id,checkout_url:recovered.url})
          .eq("store_id",storeId).eq("order_id",orderId).is("preference_id",null)
          .select("preference_id").maybeSingle();
        if(saveError||saved?.preference_id!==recovered.id)return reply(503);
        evidence.preference_id=recovered.id;
      }
      if(!payment.order?.id)return reply(503);
      merchantOrder=await mpRequest<MerchantOrderEvidence>(storeId,
        "/merchant_orders/"+encodeURIComponent(String(payment.order.id)));
    }
    const proof=verifyPaymentProof({
      payment,attempt:evidence,orderId,totalCents:cents,merchantId,environment,merchantOrder,
    });
    if(!proof.valid)return reply(503);
    const eventKey="mp:"+createHash("sha256").update([
      id,payment.status,payment.date_last_updated??"",String(payment.transaction_amount)
    ].join("|")).digest("hex");
    const {data:recorded,error:recordError}=await db.rpc("record_storefront_payment",{
      shop:storeId,order_ref:orderId,payment_key:id,amount:cents,
      outcome:mapMercadoPagoPaymentStatus(payment.status),event_key:eventKey,
    });
    return !recordError&&typeof recorded==="string"?reply(200):reply(503);
  }catch{return reply(503);}
}
