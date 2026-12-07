import {bearer,cents,decimalId,identityMismatch,integer,invalid,record,textField} from "../../provider-protocol.server.ts";
const origin="https://api.mercadolibre.com";
function read(access:string,path:string){
  return new Request(origin+path,{headers:bearer(access),redirect:"error",signal:AbortSignal.timeout(15000)});
}
export function mercadoLivreOrderRequest(access:string,orderId:string){
  return read(access,"/orders/"+decimalId(orderId));
}
export function mercadoLivreListingRequest(access:string,itemId:string){
  if(!/^MLB[0-9]{1,20}$/.test(itemId))throw invalid();
  return read(access,"/items/"+itemId);
}
export function mercadoLivreStockRequest(access:string,upId:string){
  if(!/^MLBU[0-9]{1,20}$/.test(upId))throw invalid();
  return read(access,"/user-products/"+upId+"/stock");
}
/** Parse order facts only. Do not infer stock action from payment or cancellation;
 * mapping of refunds, risk, partial orders and variant IDs belongs to reconciliation. */
export function mercadoLivreOrderFacts(value:unknown,expectedAccount:string,expectedOrder:string){
  const data=record(value),seller=record(data.seller);
  const accountId=decimalId(seller.id),orderId=decimalId(data.id);
  if(accountId!==decimalId(expectedAccount)||orderId!==decimalId(expectedOrder))throw identityMismatch();
  if(data.currency_id!=="BRL"||!Array.isArray(data.order_items)||!data.order_items.length||data.order_items.length>500)throw invalid();
  const lines=data.order_items.map(raw=>{
    const line=record(raw),item=record(line.item),listingId=textField(item.id,40);
    if(!/^MLB[0-9]{1,20}$/.test(listingId)||line.currency_id!=="BRL")throw invalid();
    return {listingId,variationId:item.variation_id==null?null:decimalId(item.variation_id),
      quantity:integer(line.quantity,1,1000000),unitPriceCents:cents(line.unit_price)};
  });
  const modified=textField(data.date_last_updated,64);
  if(!Number.isFinite(Date.parse(modified)))throw invalid();
  return {accountId,orderId,status:textField(data.status,80),modified,totalCents:cents(data.total_amount),
    lines,risk:Array.isArray(data.tags)&&data.tags.includes("fraud_risk_detected")};
}
/** A notification is an untrusted hint, NEVER an authenticated order or stock change. */
export function mercadoLivreOrderHint(value:unknown,appId:string){
  const data=record(value);
  if(data.topic!=="orders_v2"||decimalId(data.application_id)!==decimalId(appId))throw invalid();
  const resource=textField(data.resource,100);
  if(!resource.startsWith("/orders/"))throw invalid();
  const orderId=decimalId(resource.slice("/orders/".length));
  return {accountId:decimalId(data.user_id),orderId};
}
