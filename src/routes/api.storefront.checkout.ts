import { observeOperation } from "../features/control/operation-outcomes.server";
import { readBoundedJson, RequestBodyTooLarge } from "../lib/bounded-json.server";
import { createFileRoute } from "@tanstack/react-router";
import { adminDb } from "../lib/asaas.server";
import { basketSchema, canonicalBasket, checkoutRequestSchema } from "../features/storefront-checkout/contracts";
import { resolveStorefrontBasket } from "../features/storefront-checkout/repository.server";
import { PublicRateLimitExceeded, requirePublicRateLimit } from "../features/storefront-checkout/rate.server";
import { createStorefrontPreference, storefrontFeatureEnabled } from "../features/storefront-checkout/mercadopago.server";

const reply=(status:number,message:string)=>Response.json({message},{status,headers:{"Cache-Control":"no-store"}});
function sameBasket(actual:unknown,expected:unknown){
  const parsed=basketSchema.safeParse(actual);
  return parsed.success && JSON.stringify(canonicalBasket(parsed.data))===JSON.stringify(expected);
}

/** Only a verified server-side order can create an MP preference. Never repeat an uncertain POST. */
export const Route=createFileRoute("/api/storefront/checkout")({
  server:{handlers:{POST:async({request})=>{
    if(!storefrontFeatureEnabled()) return reply(503,"Checkout em homologação.");
    return observeOperation("storefront_checkout", async()=>{
    let json: unknown;
    try { json=await readBoundedJson(request); } catch (error) {
      const status=error instanceof RequestBodyTooLarge?413:400;
      return reply(status,"Dados do pedido inválidos.");
    }
    const parsed=checkoutRequestSchema.safeParse(json);
    if(!parsed.success) return reply(400,"Dados do pedido inválidos.");
    const input=parsed.data;
    const db=adminDb();
    try{
      await requirePublicRateLimit(db,request,input.slug,"checkout");
      const basket=await resolveStorefrontBasket(db,input.slug,input.basket);
      const {data:quote,error:quoteError}=await db.from("storefront_shipping_quotes")
        .select("basket,product_total_cents,shipping_cents,expires_at,kind,destination_cep,coupon_code,discount_cents")
        .eq("id",input.quoteId).eq("store_id",basket.storeId)
        .eq("request_key",input.requestKey).maybeSingle();
      if(quoteError || !quote || Date.parse(quote.expires_at)<=Date.now() ||
          !sameBasket(quote.basket,basket.canonical) ||
          Number(quote.product_total_cents)!==basket.productTotalCents || quote.coupon_code!==(input.coupon??""))
        return reply(409,"Cotação expirada ou carrinho alterado. Recalcule o frete.");
      if((quote.kind==="pickup"&&!basket.allowPickup)||(quote.kind==="melhorenvio"&&!basket.shippingEnabled))return reply(409,"A modalidade de entrega foi alterada. Recalcule o frete.");
      if(quote.kind==="melhorenvio" && (!input.deliveryAddress ||
          input.deliveryAddress.postalCode!==quote.destination_cep))
        return reply(400,"Informe o endereço completo do destinatário.");
      if(quote.kind==="pickup" && input.deliveryAddress)
        return reply(400,"Retirada não deve conter endereço de entrega.");
      const {data:orderId,error:orderError}=await db.rpc("start_storefront_checkout_coupon",{
        shop:basket.storeId,request_key:input.requestKey,
        customer_name:input.buyerName,customer_email:input.buyerEmail,
        customer_phone:input.buyerPhone,
        basket:basket.canonical,selected_quote:input.quoteId,
        delivery_address:input.deliveryAddress ?? {},coupon:input.coupon??"",
      });
      if(orderError || typeof orderId!=="string") return reply(409,"Pedido não disponível. Confira o estoque.");

      const {data:order,error:loadError}=await db.from("orders")
        .select("id,store_id,buyer_email,items,shipping_cents,total_cents,payment_status,discount_cents")
        .eq("id",orderId).eq("store_id",basket.storeId).maybeSingle();
      if(loadError || !order || !Array.isArray(order.items) || order.payment_status!=="pending")
        return reply(409,"Pedido indisponível para pagamento.");

      // insert ignoreDuplicates allows concurrent requests for the same order ID.
      const {error:insertError}=await db.from("storefront_payment_attempts")
        .upsert({order_id:order.id,store_id:basket.storeId},{
          onConflict:"order_id",ignoreDuplicates:true,
        });
      if(insertError) throw insertError;
      const {data:attempt,error:attemptError}=await db.from("storefront_payment_attempts")
        .select("preference_id,checkout_url")
        .eq("order_id",order.id).eq("store_id",basket.storeId).maybeSingle();
      if(attemptError || !attempt) throw attemptError ?? new Error("Tentativa ausente.");
      if(attempt.preference_id && attempt.checkout_url)
        return Response.json({checkoutUrl:attempt.checkout_url,orderId:order.id},
          {headers:{"Cache-Control":"no-store"}});

      // A reservation is never released after a timeout/5xx: reconcile with MP first.
      const {data:claimed,error:claimError}=await db.from("storefront_payment_attempts")
        .update({creation_started_at:new Date().toISOString()})
        .eq("order_id",order.id).eq("store_id",basket.storeId)
        .is("creation_started_at",null).select("order_id").maybeSingle();
      if(claimError) throw claimError;
      if(!claimed) return reply(409,"Pagamento em preparação ou conciliação. Não repita a cobrança.");

      const created=await createStorefrontPreference({
        ...order,store_slug:basket.slug,total_cents:Number(order.total_cents),
        shipping_cents:Number(order.shipping_cents),discount_cents:Number(order.discount_cents),maxInstallments:basket.maxInstallments,
      });
      const {data:saved,error:saveError}=await db.from("storefront_payment_attempts")
        .update({preference_id:created.id,checkout_url:created.url})
        .eq("order_id",order.id).eq("store_id",basket.storeId)
        .is("preference_id",null).select("order_id").maybeSingle();
      if(saveError || !saved) throw saveError ?? new Error("Falha ao vincular pagamento.");
      await db.from("orders").update({checkout_preference_id:created.id})
        .eq("id",order.id).eq("store_id",basket.storeId);
      return Response.json({checkoutUrl:created.url,orderId:order.id},
        {headers:{"Cache-Control":"no-store"}});
    } catch (error) {
      if(error instanceof PublicRateLimitExceeded)return reply(429,error.message);
      return reply(503,"Não foi possível preparar o pagamento. O pedido não será cobrado novamente automaticamente.");
    }
    });
  }}},
});
