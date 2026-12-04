import type {SupabaseClient} from "@supabase/supabase-js";
import {validMerchantPublicKey} from "../commerce/oauth-providers.server.ts";
import {mpMode,storefrontFeatureEnabled,appBaseUrl,mpRequest,confirmMerchantPayment,type MercadoPagoPayment,type PurchaseRecord} from "./mercadopago.server.ts";
import {cardChallenge,cardPaymentPayload,type CardData} from "./card-contract.ts";
export function transparentCardEnabled(){return storefrontFeatureEnabled()&&process.env.STOREFRONT_TRANSPARENT_CARD_ENABLED==="true";}
export async function cardMerchant(db:SupabaseClient,storeId:string){
 if(!transparentCardEnabled())return null;
 const {data,error}=await db.from("commerce_connections").select("provider_user_id,provider_public_key")
   .eq("store_id",storeId).eq("provider","mercadopago").eq("environment",mpMode()).maybeSingle();
 if(error||!data?.provider_user_id)return null;
 const key=validMerchantPublicKey(data.provider_public_key);
 if(!key)return null;
 return {merchantId:String(data.provider_user_id),publicKey:key};
}
export async function startEmbeddedCard(db:SupabaseClient,order:PurchaseRecord,card:CardData){
 const connection=await cardMerchant(db,order.store_id);
 const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
 if(!connection)return reply({message:"Cartão interno indisponível."},400);
 const payload=cardPaymentPayload(order,card,appBaseUrl());
 const {data:claimed,error}=await db.rpc("claim_storefront_pix",{shop:order.store_id,order_ref:order.id,mode:"card"});
 if(error)throw error;
 if(claimed!==true)return reply({message:"Pagamento em preparação ou conciliação. Não repita a cobrança."},409);
 const payment=await mpRequest<MercadoPagoPayment>(order.store_id,"/v1/payments",{
   method:"POST",body:JSON.stringify(payload),headers:{"X-Idempotency-Key":order.id+"-card"},
 });
 confirmMerchantPayment(payment,order,connection.merchantId,mpMode());
 const id=String(payment.id);
 if(!/^\d{1,24}$/.test(id)||!["credit_card","debit_card","prepaid_card"].includes(payment.payment_type_id??"")||payment.payment_method_id!==card.paymentMethodId)throw Error("Pagamento incompatível.");
 const {data:saved,error:saveError}=await db.from("storefront_payment_attempts").update({card_payment_id:id})
 .eq("order_id",order.id).eq("store_id",order.store_id).eq("payment_mode","card").is("card_payment_id",null).select("order_id").maybeSingle();
 if(saveError||!saved)throw Error("Pagamento em conciliação.");
 return reply({orderId:order.id,totalCents:order.total_cents,status:"pending",method:"card",challenge:cardChallenge(payment),publicKey:connection.publicKey});
}
