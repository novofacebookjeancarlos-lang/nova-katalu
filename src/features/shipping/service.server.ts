import { melhorEnvioUserAgent } from "../commerce/oauth-providers.server";
import {discountedLines} from "../../lib/discount-allocation";
import { adminDb } from "../../lib/asaas.server";
import { publicDb } from "../../lib/supabase";
import { getMerchantProviderToken } from "../commerce/provider-token.server";
import { providerEnvironment } from "../commerce/oauth-providers.server";
import { meShippingOrigin } from "../storefront-checkout/melhorenvio.server";
import {checkCommercialOperation} from "../commerce/operational-authority.server.ts";
import { brlToCents } from "../storefront-checkout/contracts";
import { shipmentRequest,providerShipmentState,confirmedAction,privatePrintUrl } from "./contracts";
type RecordRow={order_id:string;store_id:string;provider_id:string|null;provider_account_id:string;environment:string;status:string;pending_action:string|null;provider_status:string|null;price_cents:number|null;tracking:string|null};
const reply=(status:number,message:string)=>Response.json({message},{status,headers:{"Cache-Control":"no-store"}});
const result=(data:object)=>Response.json(data,{headers:{"Cache-Control":"no-store"}});
const summary=(row:RecordRow|null)=>row?{status:row.status,pendingAction:row.pending_action,priceCents:row.price_cents,tracking:row.tracking,providerStatus:row.provider_status}:null;
const shipmentPaths={cancel:"shipment/cancel"} as const;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
async function meRequest(token:string,path:string,body?:object){
 const userAgent=melhorEnvioUserAgent();
 const response=await fetch(meShippingOrigin()+"/api/v2/me/"+path,{
  method:body?"POST":"GET",redirect:"error",signal:AbortSignal.timeout(20000),
  headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json","User-Agent":userAgent},
  ...(body?{body:JSON.stringify(body)}:{})
 });
 if(!response.ok)throw new Error("Solicitação não confirmada pelo Melhor Envio.");
 return response.json();
}
function readPrice(value:unknown){try{return brlToCents(value);}catch{return null;}}
export async function shipmentHandler(request:Request){
 const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
 if(!token)return reply(401,"Entre novamente para gerenciar o envio.");
 const auth=publicDb(token);if(!auth)return reply(503,"Serviço indisponível.");
 const parsed=shipmentRequest.safeParse(await request.json().catch(()=>null));
 if(!parsed.success)return reply(400,"Confira os dados de envio e da nota fiscal.");
 const input=parsed.data;
 try{
  const {data:{user}}=await auth.auth.getUser(token);
  if(!user)return reply(401,"Entre novamente para gerenciar o envio.");
  const {data:owner,error:ownerError}=await auth.rpc("owns_store",{store:input.shop});
  if(ownerError||!owner)return reply(403,"Loja indisponível.");
  const db=adminDb();
  const {data:order,error:orderError}=await db.from("orders").select("id,store_id,buyer,buyer_email,buyer_phone,shipping_address,shipping_quote_id,payment_status,fulfillment_status,channel,items,discount_cents")
   .eq("id",input.orderId).eq("store_id",input.shop).maybeSingle();
  if(orderError||!order||order.channel!=="online"||!order.shipping_quote_id)return reply(404,"Pedido indisponível.");
  const {data:quote,error:quoteError}=await db.from("storefront_shipping_quotes").select("kind,service_id,origin_cep,destination_cep,package_snapshot,shipping_cents,product_total_cents").eq("id",order.shipping_quote_id).eq("store_id",input.shop).maybeSingle();
  if(quoteError||!quote)return reply(404,"Cotação de envio indisponível.");
  const {data:existing,error:readError}=await db.from("storefront_shipments").select("*").eq("order_id",input.orderId).eq("store_id",input.shop).maybeSingle();
  if(readError)throw readError;
  const row=existing as RecordRow|null;
  if(input.action==="status")return result({shipment:summary(row),kind:quote.kind,eligible:quote.kind==="melhorenvio"&&order.payment_status==="paid"&&order.fulfillment_status==="ready"&&process.env.ME_FULFILLMENT_ENABLED==="true",quotedPriceCents:quote.shipping_cents,...(quote.kind==="manual_delivery"?{deliveryAddress:order.shipping_address}:{}),});
  const commercial=await checkCommercialOperation(db,input.shop,"integration.melhorenvio");
  if(commercial)return commercial;
  if(process.env.ME_FULFILLMENT_ENABLED!=="true"||process.env.ENABLE_COMMERCE_OAUTH!=="true")return reply(503,"Envios ainda em homologação.");
  if(quote.kind!=="melhorenvio")return reply(409,"Este pedido não usa etiqueta do Melhor Envio.");
  if(["create","buy","generate"].includes(input.action)&&(order.payment_status!=="paid"||order.fulfillment_status!=="ready"))return reply(409,"Confirme o pagamento e a disponibilidade antes de enviar.");
  const {data:connection,error:connectionError}=await db.from("commerce_connections").select("provider_user_id,environment").eq("store_id",input.shop).eq("provider","melhorenvio").maybeSingle();
  if(connectionError||!connection||connection.environment!==providerEnvironment("melhorenvio")||!connection.provider_user_id)return reply(409,"Conecte sua conta do Melhor Envio.");
  if(row&&(row.environment!==connection.environment||row.provider_account_id!==connection.provider_user_id))return reply(409,"Reconecte a mesma conta usada neste envio.");
  const access=await getMerchantProviderToken(input.shop,"melhorenvio");
  if(input.action==="create"){
   if(row)return reply(409,"O envio já foi iniciado. Consulte a situação.");
   if(!Array.isArray(quote.package_snapshot)||quote.package_snapshot.length!==1||!quote.origin_cep||input.sender.postal_code!==quote.origin_cep||!/^\d{1,8}$/.test(quote.service_id))return reply(422,"A cotação não possui um volume válido ou o CEP de origem mudou.");
   const address=order.shipping_address;
   if(!address||address.postalCode!==quote.destination_cep||!order.buyer_email||!order.buyer_phone||!Array.isArray(order.items)||!order.items.length)return reply(422,"Endereço ou itens do pedido incompletos.");
   // Merchant confirms the real NF-e matches the stored order and the allocated discount.
   const net=discountedLines(order.items as {name:string;quantity:number;price_cents:number}[],Number(order.discount_cents));
   const products=net.map(item=>({name:item.name,quantity:item.quantity,unitary_value:item.price_cents/100}));
   const insured=net.reduce((sum,item)=>sum+item.quantity*item.price_cents,0);
   if(insured!==Number(quote.product_total_cents)-Number(order.discount_cents))return reply(422,"Valor fiscal divergente do pedido.");
   const body={service:Number(quote.service_id),from:input.sender,to:{name:order.buyer,email:order.buyer_email,phone:order.buyer_phone,
      ...(input.recipientDocument.length===11?{document:input.recipientDocument}:{company_document:input.recipientDocument}),
      address:address.street,number:address.number,district:address.district,city:address.city,postal_code:address.postalCode,state_abbr:address.state,complement:address.complement??"",country_id:"BR"},
     products,volumes:quote.package_snapshot,options:{invoice:{key:input.invoiceKey},insurance_value:insured/100,receipt:false,own_hand:false,reverse:false,platform:"Katálu",tags:[{tag:order.id,url:null}]}};
   const {data:claimed,error:claimError}=await db.from("storefront_shipments").upsert({order_id:order.id,store_id:input.shop,environment:connection.environment,provider_account_id:connection.provider_user_id,status:"creating",pending_action:"create"},{onConflict:"order_id",ignoreDuplicates:true}).select("order_id").maybeSingle();
   if(claimError)throw claimError;
   if(!claimed)return reply(409,"O envio já foi iniciado. Consulte a situação.");
   const created=await meRequest(access,"cart",body);
   if(typeof created?.id!=="string"||!uuid.test(created.id))return reply(502,"Não foi possível confirmar o envio. Não repita; consulte sua conta do Melhor Envio.");
   const {data:saved,error:saveError}=await db.from("storefront_shipments").update({provider_id:created.id,status:"cart",pending_action:null,price_cents:readPrice(created.price),updated_at:new Date().toISOString()}).eq("order_id",order.id).eq("store_id",input.shop).eq("pending_action","create").select("*").single();
   if(saveError)throw saveError;
   return result({shipment:summary(saved as RecordRow)});
  }
  if(!row?.provider_id||!uuid.test(row.provider_id))return reply(409,"Envio sem identificador confirmado. Confira o carrinho no Melhor Envio antes de tentar novamente.");
  async function synchronize(){
   const current=await meRequest(access,"orders/"+row!.provider_id);
   if(current?.id!==row!.provider_id)throw new Error("Etiqueta não confirmada.");
   const status=providerShipmentState(current);
   const pending=confirmedAction(row!.pending_action,status)?null:row!.pending_action;
   // The action marker is also a compare-and-set fence against concurrent operations.
   let update=db.from("storefront_shipments").update({status,provider_status:typeof current.status==="string"?current.status.slice(0,80):null,
     tracking:typeof current.tracking==="string"?current.tracking.slice(0,100):null,
     price_cents:readPrice(current.price)??row!.price_cents,pending_action:pending,updated_at:new Date().toISOString()}).eq("order_id",input.orderId).eq("store_id",input.shop);
   update=row!.pending_action?update.eq("pending_action",row!.pending_action):update.is("pending_action",null);
   const {data,error}=await update.select("*").maybeSingle();
   if(error||!data)throw new Error("A situação do envio mudou. Atualize.");
   return data as RecordRow;
  }
  if(input.action==="sync")return result({shipment:summary(await synchronize())});
  if(row.pending_action)return reply(409,"Há uma operação sem confirmação. Atualize a situação antes de repetir.");
  if(input.action==="print"){
   if(!["generated","posted","delivered"].includes(row.status))return reply(409,"Gere a etiqueta antes de imprimir.");
   const printed=await meRequest(access,"shipment/print",{orders:[row.provider_id],mode:"private"});
   return result({printUrl:privatePrintUrl(printed?.url)});
  }
  const allowed=input.action==="buy"?row.status==="cart"&&row.price_cents!==null&&row.price_cents===input.expectedPriceCents:
    input.action==="generate"?row.status==="paid":
    input.action==="cancel"?["cart","paid","generated"].includes(row.status):false;
  if(!allowed)return reply(409,"A situação ou o valor do envio mudou. Atualize antes de continuar.");
  if(input.action==="buy"){
   const cart=await meRequest(access,"cart/"+row.provider_id);
   if(cart?.id!==row.provider_id||readPrice(cart.price)!==input.expectedPriceCents)return reply(409,"O valor da etiqueta mudou. Atualize antes de comprar.");
  }
  const {data:claimed,error:claimError}=await db.from("storefront_shipments").update({pending_action:input.action,updated_at:new Date().toISOString()})
   .eq("order_id",order.id).eq("store_id",input.shop).eq("status",row.status).is("pending_action",null).select("order_id").maybeSingle();
  if(claimError||!claimed)return reply(409,"Outra operação está em andamento.");
  row.pending_action=input.action;
  if(input.action==="buy")await meRequest(access,"shipment/checkout",{orders:[row.provider_id]});
  if(input.action==="generate")await meRequest(access,"shipment/generate",{orders:[row.provider_id]});
  if(input.action==="cancel")await meRequest(access,shipmentPaths.cancel,{order:{id:row.provider_id,reason_id:2,description:input.reason}});
  return result({shipment:summary(await synchronize())});
 }catch{return reply(502,"Não foi possível confirmar a operação. Atualize a situação antes de repetir.");}
}
