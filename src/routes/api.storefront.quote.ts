import { observeOperation, recordOperationOutcome } from "../features/control/operation-outcomes.server";
import { readBoundedJson, RequestBodyTooLarge } from "../lib/bounded-json.server";
import { createFileRoute } from "@tanstack/react-router";
import { adminDb } from "../lib/asaas.server";
import { basketSchema, canonicalBasket, quoteRequestSchema } from "../features/storefront-checkout/contracts";
import { resolveStorefrontBasket } from "../features/storefront-checkout/repository.server";
import { PublicRateLimitExceeded, requirePublicRateLimit } from "../features/storefront-checkout/rate.server";
import { calculateShipping, type ShippingRate } from "../features/storefront-checkout/melhorenvio.server";
import { storefrontFeatureEnabled } from "../features/storefront-checkout/mercadopago.server";

const sameBasket=(actual:unknown,expected:unknown)=>{const parsed=basketSchema.safeParse(actual); return parsed.success && JSON.stringify(canonicalBasket(parsed.data))===JSON.stringify(expected);};

const unavailable=() => Response.json({ message:"Frete ainda não disponível nesta loja." },
  {status:503,headers:{"Cache-Control":"no-store"}});

export const Route=createFileRoute("/api/storefront/quote")({
  server:{handlers:{POST:async({request})=>{
    if(!storefrontFeatureEnabled()) return unavailable();
    return observeOperation("shipping_quote", async()=>{
    let json: unknown;
    try { json=await readBoundedJson(request); } catch (error) {
      const status=error instanceof RequestBodyTooLarge?413:400;
      return Response.json({message:"Confira o CEP e os produtos."},{status});
    }
    const body=quoteRequestSchema.safeParse(json);
    if(!body.success) return Response.json({message:"Confira o CEP e os produtos."},{status:400});
    const input=body.data;
    const db=adminDb();
    try {
      await requirePublicRateLimit(db,request,input.slug,"quote");
      const basket=await resolveStorefrontBasket(db,input.slug,input.basket);
      const {data:previous,error:readError}=await db.from("storefront_shipping_quotes")
        .select("id,basket,service_id,service_name,shipping_cents,expires_at,kind,destination_cep,product_total_cents,coupon_code,discount_cents")
        .eq("store_id",basket.storeId).eq("request_key",input.requestKey);
      if(readError) throw readError;
      if(previous?.length){
        const same=previous.every(quote=>sameBasket(quote.basket,basket.canonical) && quote.destination_cep===input.destinationCep && Number(quote.product_total_cents)===basket.productTotalCents && quote.coupon_code===(input.coupon??""));
        if(!same) return Response.json({message:"Carrinho alterado. Refaça a solicitação de frete."},{status:409});
        const valid=previous.filter(quote=>Date.parse(quote.expires_at)>Date.now());
        if(!valid.length) return Response.json({message:"A cotação venceu. Atualize sua sacola."},{status:409});
        return Response.json({productTotalCents:basket.productTotalCents,maxInstallments:basket.maxInstallments??1,quotes:valid.map(quote=>({
          id:quote.id,service:quote.service_name,priceCents:quote.shipping_cents,
          expiresAt:quote.expires_at,kind:quote.kind,discountCents:quote.discount_cents,
        }))},{headers:{"Cache-Control":"no-store"}});
      }

      const {data:discount,error:discountError}=await db.rpc("storefront_coupon_discount",{shop:basket.storeId,coupon:input.coupon??"",subtotal:basket.productTotalCents});
      if(discountError || !Number.isSafeInteger(discount))return Response.json({message:"Cupom indisponível. Confira o código e o valor mínimo."},{status:422});
      const rates:({kind:"melhorenvio"|"pickup"} & ShippingRate)[]=[];
      let shippingNotice:string|undefined;
      if(basket.allowPickup){
        rates.push({kind:"pickup",serviceId:"pickup",name:"Retirar na loja",priceCents:0,days:null});
      }
      const measuresReady=basket.lines.every(line=>line.width_cm && line.height_cm &&
        line.length_cm && line.weight_kg);
      if(basket.shippingEnabled && basket.originCep && measuresReady){
        try {
          const quoted=await calculateShipping(basket.storeId,basket.originCep,input.destinationCep,
            basket.lines.map(line=>({
              id:line.variant,quantity:line.quantity,unit_price_cents:line.price_cents,
              width_cm:line.width_cm!,height_cm:line.height_cm!,
              length_cm:line.length_cm!,weight_kg:line.weight_kg!,
            })));
          // First release only offers a single validated package. Multi-volume orders require per-package fiscal reconciliation.
          for(const item of quoted.filter(rate=>rate.volumes?.length===1 && !/azul|latam|buslog/i.test(rate.name)).slice(0,8)){
            rates.push({...item,kind:"melhorenvio"});
          }
          if(!rates.some(rate=>rate.kind==="melhorenvio"))
            shippingNotice="O Melhor Envio não retornou serviços compatíveis com este carrinho. Consulte a loja.";
        } catch {
          shippingNotice="Não foi possível consultar o Melhor Envio agora. Tente novamente.";
          await recordOperationOutcome("shipping_quote","error").catch(()=>{});
        }
      } else if(!basket.shippingEnabled){
        shippingNotice="Entrega por transportadora não está habilitada nesta loja. Confira a conexão Melhor Envio e o CEP de origem.";
      } else if(!basket.originCep){
        shippingNotice="A loja precisa cadastrar e publicar um CEP de origem válido.";
      } else if(!measuresReady){
        shippingNotice="A loja precisa informar peso e dimensões dos produtos para oferecer frete.";
      }
      if(!rates.length) return Response.json({
        message:shippingNotice??"Configure entrega ou habilite retirada na loja.",
      },{status:422,headers:{"Cache-Control":"no-store"}});
      const expiresAt=new Date(Date.now()+10*60_000).toISOString();
      const payload=rates.map(item=>({
        store_id:basket.storeId,request_key:input.requestKey,
        destination_cep:input.destinationCep,basket:basket.canonical,
        product_total_cents:basket.productTotalCents,coupon_code:input.coupon??"",discount_cents:discount,service_id:item.serviceId,
        service_name:item.name,kind:item.kind,shipping_cents:item.priceCents,
        expires_at:expiresAt,origin_cep:item.kind==="melhorenvio"?basket.originCep:null,package_snapshot:item.volumes??[],
      }));
      const {error:writeError}=await db.from("storefront_shipping_quotes")
        .upsert(payload,{onConflict:"store_id,request_key,service_id",ignoreDuplicates:true});
      if(writeError) throw writeError;
      const {data:confirmed,error:confirmError}=await db.from("storefront_shipping_quotes")
        .select("id,basket,service_name,shipping_cents,kind,expires_at,destination_cep,product_total_cents,coupon_code,discount_cents")
        .eq("store_id",basket.storeId).eq("request_key",input.requestKey);
      if(confirmError || !confirmed?.length) throw confirmError ?? new Error("Cotação indisponível.");
      if(confirmed.some(q=>!sameBasket(q.basket,basket.canonical)||q.destination_cep!==input.destinationCep||Number(q.product_total_cents)!==basket.productTotalCents||q.coupon_code!==(input.coupon??"")))
        return Response.json({message:"Cotação modificada. Refaça o carrinho."},{status:409});
      return Response.json({productTotalCents:basket.productTotalCents,maxInstallments:basket.maxInstallments??1,shippingNotice,quotes:confirmed.map(q=>({
        id:q.id,service:q.service_name,priceCents:q.shipping_cents,kind:q.kind,
        expiresAt:q.expires_at,discountCents:q.discount_cents,
      }))},{headers:{"Cache-Control":"no-store"}});
    } catch (error) {
      if(error instanceof PublicRateLimitExceeded)return Response.json({message:error.message},{status:429});
      return unavailable();
    }
    });
  }}},
});
