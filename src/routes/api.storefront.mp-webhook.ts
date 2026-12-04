import { observeOperation } from "../features/control/operation-outcomes.server";
import { readBoundedJson, RequestBodyTooLarge } from "../lib/bounded-json.server";
import { createHash } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { adminDb } from "../lib/asaas.server";
import {
  storefrontFeatureEnabled, readMerchantPayment, confirmMerchantPayment, mpMode,
} from "../features/storefront-checkout/mercadopago.server";
import { validateMercadoPagoWebhook, mapMercadoPagoPaymentStatus }
  from "../features/storefront-checkout/webhook-security.server";

const reply=(status:number)=>new Response(null,{status,headers:{"Cache-Control":"no-store"}});

/** Webhook from MP: signature is checked before using any body fields. */
export const Route=createFileRoute("/api/storefront/mp-webhook")({
  server:{handlers:{POST:async({request})=>{
    if(!storefrontFeatureEnabled()) return reply(503);
    return observeOperation("mercadopago_webhook", async()=>{
    const url=new URL(request.url);
    const signature=request.headers.get("x-signature");
    const requestId=request.headers.get("x-request-id");
    if(!signature||!requestId)return reply(401);
    let body: {data?:{id?:unknown};type?:unknown;user_id?:unknown};
    try { body=(await readBoundedJson(request) ?? {}) as typeof body; }
    catch (error) { return reply(error instanceof RequestBodyTooLarge?413:400); }
    const id=String(url.searchParams.get("data.id") ?? body?.data?.id ?? "");
    const topic=String(url.searchParams.get("type") ?? body?.type ?? "");
    if(!validateMercadoPagoWebhook(signature,requestId,id,process.env.MP_WEBHOOK_SECRET))
      return reply(401);
    if(topic && topic!=="payment") return reply(204);
    if(!/^\d{1,24}$/.test(id) || body?.user_id == null ||
       !/^\d{1,24}$/.test(String(body.user_id))) return reply(400);

    const db=adminDb();
    try{
      const {data:runtime,error:runtimeError}=await db.from("storefront_checkout_runtime")
        .select("enabled,environment").eq("singleton",true).single();
      if(runtimeError || !runtime?.enabled || runtime.environment!==mpMode()) return reply(503);
      const {data:connected,error:connectError}=await db.from("commerce_connections")
        .select("store_id,provider_user_id").eq("provider","mercadopago")
        .eq("provider_user_id",String(body.user_id)).eq("environment",mpMode()).limit(2);
      if(connectError || connected?.length!==1) return reply(503);
      const storeId=connected[0].store_id;
      const payment=await readMerchantPayment(storeId,id);
      if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(
        String(payment.external_reference ?? ""))) return reply(503);
      const orderId=String(payment.external_reference);
      const {data:order,error:orderError}=await db.from("orders")
        .select("id,store_id,total_cents,shipping_cents,buyer_email,items,channel")
        .eq("id",orderId).eq("store_id",storeId).maybeSingle();
      if(orderError || !order || order.channel!=="online") return reply(503);
      const {data:attempt,error:attemptError}=await db.from("storefront_payment_attempts")
        .select("payment_mode,pix_payment_id,card_payment_id").eq("order_id",orderId).eq("store_id",storeId).maybeSingle();
      if(attemptError)return reply(503);
      if(attempt?.payment_mode==="pix" && (payment.payment_method_id!=="pix" ||
          (attempt.pix_payment_id!==null && attempt.pix_payment_id!==id)))return reply(409);
      if(attempt?.payment_mode==="card" && (!["credit_card","debit_card","prepaid_card"].includes(payment.payment_type_id??"") || (attempt.card_payment_id!==null&&attempt.card_payment_id!==id)))return reply(409);
      const cents=confirmMerchantPayment(payment,{
        ...order,total_cents:Number(order.total_cents),
      },connected[0].provider_user_id,mpMode());
      const outcome=mapMercadoPagoPaymentStatus(payment.status);
      const eventKey="mp:"+createHash("sha256").update([
        id,payment.status,payment.date_last_updated ?? "",String(payment.transaction_amount),
      ].join("|")).digest("hex");
      const {data:state,error:recordError}=await db.rpc("record_storefront_payment",{
        shop:storeId,order_ref:orderId,payment_key:id,amount:cents,
        outcome,event_key:eventKey,
      });
      if(recordError || typeof state!=="string") return reply(503);
      return reply(204);
    }catch{return reply(503);}
    });
  }}},
});
