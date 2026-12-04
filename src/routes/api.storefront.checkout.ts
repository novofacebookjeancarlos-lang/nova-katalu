import { observeOperation } from "../features/control/operation-outcomes.server";
import { readBoundedJson, RequestBodyTooLarge } from "../lib/bounded-json.server";
import { createFileRoute } from "@tanstack/react-router";
import { adminDb } from "../lib/asaas.server";
import { basketSchema, canonicalBasket, checkoutRequestSchema } from "../features/storefront-checkout/contracts";
import { resolveStorefrontBasket } from "../features/storefront-checkout/repository.server";
import { PublicRateLimitExceeded, requirePublicRateLimit } from "../features/storefront-checkout/rate.server";
import { cardMerchant,startEmbeddedCard,transparentCardEnabled } from "../features/storefront-checkout/embedded-card.server";
import { startEmbeddedPix, embeddedPixStatus } from "../features/storefront-checkout/embedded-pix.server";
import { transparentPixEnabled, createStorefrontPreference, recoverStorefrontPreference, MercadoPagoHttpError, MercadoPagoPreparationError, storefrontFeatureEnabled } from "../features/storefront-checkout/mercadopago.server";

const reply=(status:number,message:string)=>Response.json({message},{status,headers:{"Cache-Control":"no-store"}});
function sameBasket(actual:unknown,expected:unknown){
  const parsed=basketSchema.safeParse(actual);
  return parsed.success && JSON.stringify(canonicalBasket(parsed.data))===JSON.stringify(expected);
}

/** Only a verified server-side order can create an MP preference. Never repeat an uncertain POST. */
export const Route=createFileRoute("/api/storefront/checkout")({
  server:{handlers:{GET:async({request})=>embeddedPixStatus(adminDb(),request),POST:async({request})=>{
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
    const mode=input.card?"card":input.pixDocument?"pix":"pro";
    if(mode==="card"&&!transparentCardEnabled())return reply(400,"Cartão interno indisponível.");
    if(mode==="pix"&&!transparentPixEnabled())return reply(503,"Pix interno ainda indisponível.");
    const db=adminDb();
    let stage="rate_limit";let operationOrderId:string|undefined;
    try{
      await requirePublicRateLimit(db,request,input.slug,"checkout");
      stage="basket";
      const basket=await resolveStorefrontBasket(db,input.slug,input.basket);
      if(input.card&&(!await cardMerchant(db,basket.storeId)||input.card.installments>(basket.maxInstallments??1)))return reply(400,"Cartão ou parcelamento indisponível.");
      stage="quote";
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
      stage="order";
      const {data:orderId,error:orderError}=await db.rpc("start_storefront_checkout_coupon",{
        shop:basket.storeId,request_key:input.requestKey,
        customer_name:input.buyerName,customer_email:input.buyerEmail,
        customer_phone:input.buyerPhone,
        basket:basket.canonical,selected_quote:input.quoteId,
        delivery_address:input.deliveryAddress ?? {},coupon:input.coupon??"",
      });
      if(orderError || typeof orderId!=="string") return reply(409,"Pedido não disponível. Confira o estoque.");

      operationOrderId=orderId;stage="load_order";
      const {data:order,error:loadError}=await db.from("orders")
        .select("id,store_id,buyer_email,items,shipping_cents,total_cents,payment_status,discount_cents")
        .eq("id",orderId).eq("store_id",basket.storeId).maybeSingle();
      if(loadError || !order || !Array.isArray(order.items) || order.payment_status!=="pending")
        return reply(409,"Pedido indisponível para pagamento.");

      // insert ignoreDuplicates allows concurrent requests for the same order ID.
      stage="attempt";
      const {error:insertError}=await db.from("storefront_payment_attempts")
        .upsert({order_id:order.id,store_id:basket.storeId,payment_mode:mode},{
          onConflict:"order_id",ignoreDuplicates:true,
        });
      if(insertError) throw insertError;
      const {data:attempt,error:attemptError}=await db.from("storefront_payment_attempts")
        .select("preference_id,checkout_url,payment_mode,pix_display")
        .eq("order_id",order.id).eq("store_id",basket.storeId).maybeSingle();
      if(attemptError || !attempt) throw attemptError ?? new Error("Tentativa ausente.");
      if(attempt.payment_mode!==mode)return reply(409,"Pagamento em preparação ou conciliação. Não repita a cobrança.");
      const purchase={...order,store_slug:basket.slug,total_cents:Number(order.total_cents),shipping_cents:Number(order.shipping_cents),discount_cents:Number(order.discount_cents),maxInstallments:basket.maxInstallments};
      if(input.card){stage="provider_card";return await startEmbeddedCard(db,purchase,input.card);}
      if(input.pixDocument){
        if(attempt.pix_display)return Response.json({orderId:order.id,pix:attempt.pix_display,totalCents:purchase.total_cents},{headers:{"Cache-Control":"no-store"}});
        stage="provider_pix";return await startEmbeddedPix(db,purchase,input.pixDocument);
      }
      if(attempt.preference_id && attempt.checkout_url)
        return Response.json({checkoutUrl:attempt.checkout_url,orderId:order.id},
          {headers:{"Cache-Control":"no-store"}});

      // A reservation is never released after a timeout/5xx: reconcile with MP first.
      const {data:claimed,error:claimError}=await db.from("storefront_payment_attempts")
        .update({creation_started_at:new Date().toISOString()})
        .eq("order_id",order.id).eq("store_id",basket.storeId)
        .eq("payment_mode","pro").is("creation_started_at",null).select("order_id").maybeSingle();
      if(claimError) throw claimError;
      stage=claimed?"provider_create":"provider_recover";
      let created;
      if(claimed){created=await createStorefrontPreference(purchase);}
      else {
        const {data:connection,error:connectionError}=await db.from("commerce_connections").select("provider_user_id").eq("store_id",basket.storeId).eq("provider","mercadopago").maybeSingle();
        if(connectionError||!connection?.provider_user_id)return reply(409,"Pagamento em preparação ou conciliação. Não repita a cobrança.");
        created=await recoverStorefrontPreference(purchase,String(connection.provider_user_id));
        if(!created)return reply(409,"Pagamento em preparação ou conciliação. Não repita a cobrança.");
      }
      stage="save_preference";
      const {data:saved,error:saveError}=await db.from("storefront_payment_attempts")
        .update({preference_id:created.id,checkout_url:created.url})
        .eq("order_id",order.id).eq("store_id",basket.storeId)
        .is("preference_id",null).select("order_id").maybeSingle();
      if(saveError) throw saveError;
      if(!saved){const {data:existing}=await db.from("storefront_payment_attempts").select("preference_id,checkout_url").eq("order_id",order.id).eq("store_id",basket.storeId).maybeSingle();if(existing?.preference_id===created.id&&existing.checkout_url)return Response.json({checkoutUrl:existing.checkout_url,orderId:order.id},{headers:{"Cache-Control":"no-store"}});throw new Error("Falha ao vincular pagamento.");}
      await db.from("orders").update({checkout_preference_id:created.id})
        .eq("id",order.id).eq("store_id",basket.storeId);
      return Response.json({checkoutUrl:created.url,orderId:order.id},
        {headers:{"Cache-Control":"no-store"}});
    } catch (error) {
      if(error instanceof PublicRateLimitExceeded)return reply(429,error.message);
      const providerStatus=error instanceof MercadoPagoHttpError?error.status:undefined;
      const providerCode=error instanceof MercadoPagoHttpError?error.code:undefined;
      const preparation=error instanceof MercadoPagoPreparationError?error.stage:undefined;
      const code=providerCode==="collector_does_not_comply_with_current_regulation"?"MP_ACCOUNT_REVIEW":
        preparation==="credentials"||providerStatus===401||providerStatus===403||providerCode==="invalid_access_token"||providerCode==="insufficient_scope"?"MP_AUTHORIZATION":
        preparation==="configuration"?"MP_CONFIGURATION":preparation==="payload"?"MP_ORDER_DATA":
        preparation==="redirect"?"MP_REDIRECT":preparation==="response"?"MP_RESPONSE":
        preparation==="network"?"MP_NETWORK":providerStatus&&providerStatus>=400&&providerStatus<500?"MP_REJECTED":
        providerStatus&&providerStatus>=500?"MP_UNAVAILABLE":stage==="save_preference"?"MP_SAVE":"MP_PREPARE";
      console.warn("storefront_checkout_failed",{stage,orderId:operationOrderId,providerStatus,providerCode,preparation,code});
      return Response.json({message:"Não foi possível preparar o pagamento. O pedido não será cobrado novamente automaticamente.",code,...(providerStatus?{providerStatus}:{})},{status:503,headers:{"Cache-Control":"no-store"}});
    }
    });
  }}},
});
