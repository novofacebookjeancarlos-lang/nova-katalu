/**
 * Commerce-only domain contracts; NO marketplace API and NO second inventory store.
 * variants.stock is the current authoritative on-hand quantity.
 */
/** Extensible code, validated against the DB registry at persistence boundary. */
export type SalesChannelCode="kataluu"|"whatsapp"|(string&{});
export function databaseChannelCode(channel:SalesChannelCode):string {
  if(channel==="kataluu"||channel==="online")return "online";
  if(typeof channel!=="string"||!(/^[a-z][a-z0-9_]{1,47}$/.test(channel)))
    throw new Error("Canal inválido.");
  return channel;
}
export type FinancialState="pending"|"paid"|"partially_refunded"|"refunded"|"disputed"|"failed";
export type FulfillmentState="pending"|"ready"|"blocked"|"shipped"|"delivered"|"returned";
export type StockMovementCause="sale"|"release"|"return_received"|"purchase"|"adjustment";

export interface ChannelOrderIdentity {
  storeId:string; channel:SalesChannelCode; externalAccountId:string;
  externalOrderId:string; originEventId:string;
}
export interface ChannelOrderLine {
  variantId:string; sku:string; quantity:number;
  listingId?:string; warehouseId?:string;
}
export interface ChannelOrder {
  identity:ChannelOrderIdentity; lines:ChannelOrderLine[];
  financialState:FinancialState; fulfillmentState:FulfillmentState;
  externalPaymentId?:string; externalShipmentId?:string;
}
export interface StockBalance {
  variantId:string; onHand:number; reserved:number; committed:number;
  safetyStock:number; inTransit:number;
}
export interface StockMovement {
  storeId:string; variantId:string; delta:number; cause:StockMovementCause;
  originChannel:SalesChannelCode; originOrderId:string; eventId:string;
}
export interface ChannelInventoryAuthority {
  // Implementation MUST use existing transactional variants/stock_adjustments,
  // with stable variant lock order, tenant checks, and DB-unique effect keys.
  reserve(order:ChannelOrderIdentity,lines:ReadonlyArray<ChannelOrderLine>):Promise<"reserved"|"already_reserved"|"insufficient">;
  release(order:ChannelOrderIdentity):Promise<void>;
  commit(order:ChannelOrderIdentity,paymentId:string):Promise<"committed"|"already_committed"|"needs_review">;
  reconcile(order:ChannelOrderIdentity):Promise<void>;
}
export function channelOrderKey(identity:ChannelOrderIdentity):string {
  for (const value of [identity.storeId,identity.channel,identity.externalAccountId,identity.externalOrderId]) {
    if(!value||value.length>200)throw new Error("Identidade externa inválida.");
  }
  return [identity.storeId,databaseChannelCode(identity.channel),identity.externalAccountId,identity.externalOrderId]
    .map(encodeURIComponent).join(":");
}
/** Aggregation is required even if the current browser rejects duplicate variations. */
export function aggregateVariantQuantities(lines:ReadonlyArray<{variantId:string;quantity:number}>):Array<{variantId:string;quantity:number}>{
  if(lines.length===0||lines.length>1000)throw new Error("Itens inválidos.");
  const grouped=new Map<string,number>();
  for(const line of lines){
    if(!line.variantId||line.variantId.length>200||!Number.isSafeInteger(line.quantity)||line.quantity<1)
      throw new Error("Quantidade ou variante inválida.");
    const quantity=(grouped.get(line.variantId)??0)+line.quantity;
    if(!Number.isSafeInteger(quantity)||quantity>2147483647)throw new Error("Quantidade acima do limite.");
    grouped.set(line.variantId,quantity);
  }
  return [...grouped].sort(([a],[b])=>a.localeCompare(b)).map(([variantId,quantity])=>({variantId,quantity}));
}
export function availableQuantity(balance:StockBalance):number{
  for (const n of [balance.onHand,balance.reserved,balance.committed,balance.safetyStock,balance.inTransit])
    if(!Number.isSafeInteger(n)||n<0)throw new Error("Saldo inválido.");
  // committed stock is already debited from onHand by the current commerce schema.
  return Math.max(0,balance.onHand-balance.reserved-balance.safetyStock);
}
export function canRestockAfterRefund(
  fulfillment:FulfillmentState, physicalReturnVerified:boolean,condition:"resellable"|"damaged"|"lost"|"unknown",
):boolean {
  // Financial reversal never proves physical return after dispatch.
  if(fulfillment==="shipped"||fulfillment==="delivered"||fulfillment==="returned")
    return physicalReturnVerified&&condition==="resellable";
  // Before shipping, stock can be released only if the shipment was not dispatched.
  return fulfillment!=="blocked"&&condition!=="damaged"&&condition!=="lost";
}
export function requiresOperationalReview(
  paymentReceived:boolean,available:boolean,fulfillment:FulfillmentState,
):boolean {
  return paymentReceived&&(!available||fulfillment==="blocked");
}

/** Provider adapter contract; no real marketplace API introduced by this foundation. */
export interface ChannelOrderImporter {
  readonly code:SalesChannelCode;
  observe(accountId:string,cursor:string|null):Promise<{orders:ReadonlyArray<ChannelOrder>;nextCursor:string|null}>;
  resolveVariant(storeId:string,externalListingId:string,sku:string):Promise<string|null>;
  acknowledge(order:ChannelOrderIdentity,eventId:string):Promise<void>;
}
