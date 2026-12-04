import { mercadoPagoFetch } from "../commerce/mercadopago-http.server.ts";
import { discountedLines } from "../../lib/discount-allocation.ts";
import { getMerchantProviderToken } from "../commerce/provider-token.server.ts";
import { brlToCents, validMercadoPagoCheckoutUrl } from "./contracts.ts";
import { pixPaymentPayload, pendingPixDisplay, type PixDocument } from "./pix-contract.ts";

export type CheckoutLine = {
  variant: string; product: string; name: string; label: string;
  quantity: number; price_cents: number; cost_cents?: number | null;
};
export type PurchaseRecord = {
  id: string; store_id: string; store_slug: string; buyer_email: string;
  maxInstallments?: number;
  total_cents: number; shipping_cents: number; discount_cents?:number; items: CheckoutLine[];
};

export type MercadoPagoPayment = {
  id: string | number; external_reference: string | null;
  status: string; transaction_amount: number; collector_id: number | string;
  currency_id?: string; live_mode?: boolean; date_last_updated?: string; payment_method_id?: string; payment_type_id?: string; status_detail?:string; refunds?:Array<{id:string|number;amount:number;status:string}>; order?:{id?:string|number;type?:string}; three_ds_info?:{external_resource_url?:string;creq?:string};
};

export type MpMode = "sandbox" | "production";
export function mpMode(env: NodeJS.ProcessEnv = process.env): MpMode {
  if (env.MP_MODE === undefined || env.MP_MODE === "sandbox") return "sandbox";
  if (env.MP_MODE === "production" && env.MP_PRODUCTION_ENABLED === "true")
    return "production";
  throw new Error("Operação Mercado Pago não homologada.");
}
export function appBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const candidate=env.PUBLIC_APP_URL;
  if (!candidate) throw new Error("Configure PUBLIC_APP_URL no servidor.");
  const url=new URL(candidate);
  if (url.protocol!=="https:" || url.username || url.password || url.search || url.hash)
    throw new Error("URL pública inválida.");
  return url.origin;
}
export function storefrontFeatureEnabled(env: NodeJS.ProcessEnv = process.env) {
  return env.ENABLE_COMMERCE_OAUTH === "true" &&
    env.STOREFRONT_CHECKOUT_ENABLED === "true";
}

const knownPreferenceErrors=new Set(["collector_does_not_comply_with_current_regulation","invalid_collector_id","invalid_access_token","invalid_items","invalid_back_urls","invalid_payment_methods","invalid_shipments","invalid_marketplace_fee","invalid_auto_return","invalid_total_amount","insufficient_scope","forbidden","unauthorized"]);
export function safePreferenceErrorCode(body:unknown):string|undefined {
  if(!body||typeof body!=="object")return;
  const value=body as {error?:unknown;cause?:unknown;code?:unknown};
  const candidates=[value.error,value.code,...(Array.isArray(value.cause)?value.cause.slice(0,5).map(c=>c?.code):[])];
  return candidates.find((c):c is string=>typeof c==="string"&&knownPreferenceErrors.has(c));
}
export class MercadoPagoHttpError extends Error {
  readonly status:number;
  readonly code:string|undefined;
  constructor(status:number,code?:string){super("Mercado Pago indisponível (HTTP "+status+").");this.name="MercadoPagoHttpError";this.status=status;this.code=code;}
}
export class MercadoPagoPreparationError extends Error {
  readonly stage:"credentials"|"configuration"|"payload"|"network"|"response"|"redirect";
  constructor(stage:MercadoPagoPreparationError["stage"]){super("Falha ao preparar Mercado Pago: "+stage);this.stage=stage;}
}

export async function mpRequest<T>(storeId: string,path: string,init?: RequestInit): Promise<T> {
  let token:string;try{token=await getMerchantProviderToken(storeId,"mercadopago");}catch{throw new MercadoPagoPreparationError("credentials");}
  let response:Response;
  try{response=await mercadoPagoFetch(path,token,init);}catch{throw new MercadoPagoPreparationError("network");}
  if(response.status>=300&&response.status<400)throw new MercadoPagoPreparationError("redirect");
  if (!response.ok){let code:string|undefined;try{code=safePreferenceErrorCode(await response.json());}catch{}throw new MercadoPagoHttpError(response.status,code);}
  try{return await response.json() as T;}catch{throw new MercadoPagoPreparationError("response");}
}

export function preferencePayload(order: PurchaseRecord,base: string) {
  if (!Array.isArray(order.items) || !order.items.length ||
      !Number.isSafeInteger(order.total_cents) || order.total_cents<=0 ||
      !Number.isSafeInteger(order.shipping_cents) || order.shipping_cents<0)
    throw new Error("Pedido incompleto.");
  let subtotal=0;
  let items=order.items.map(line => {
    if (!Number.isSafeInteger(line.price_cents) || line.price_cents<0 ||
        !Number.isSafeInteger(line.quantity) || line.quantity<1 || line.quantity>999 ||
        typeof line.name!=="string" || !line.name.trim())
      throw new Error("Item de pedido inválido.");
    subtotal+=line.price_cents*line.quantity;
    return {
      id:line.variant, title:line.label && line.label!=="Padrão" ? line.name+" / "+line.label : line.name,
      quantity:line.quantity,currency_id:"BRL",unit_price:line.price_cents/100,
    };
  });
  const discount=order.discount_cents??0;
  if(!Number.isSafeInteger(discount)||discount<0||discount>=subtotal||subtotal-discount+order.shipping_cents!==order.total_cents)
    throw new Error("Total do pedido divergente.");
  if(discount){
    const net=discountedLines(order.items,discount);
    // Preserve the fiscal item detail when representable in the gateway.
    items=net.some(line=>line.price_cents===0)?[{id:order.id,title:"Produtos do pedido "+order.id.slice(0,8)+" (com desconto)",quantity:1,currency_id:"BRL",unit_price:(subtotal-discount)/100}]:net.map((line,index)=>({id:line.variant+"-"+index,title:line.label&&line.label!=="Padrão"?line.name+" / "+line.label:line.name,quantity:line.quantity,currency_id:"BRL",unit_price:line.price_cents/100}));
  }
  return {
    items,
    payer:{email:order.buyer_email},
    ...(order.maxInstallments === undefined ? {} : {payment_methods:{installments:order.maxInstallments}}),
    external_reference:order.id,
    notification_url:base+"/api/storefront/mp-webhook",
    back_urls:{
      success:base+"/loja/"+encodeURIComponent(order.store_slug)+"?pagamento=aprovado",
      pending:base+"/loja/"+encodeURIComponent(order.store_slug)+"?pagamento=pendente",
      failure:base+"/loja/"+encodeURIComponent(order.store_slug)+"?pagamento=falhou",
    },
    ...(order.shipping_cents>0 ? { shipments:{ cost: order.shipping_cents/100, mode:"not_specified" } } : {}),
    auto_return:"approved",
  };
}

type MPPreference = {id:string;init_point?:string;sandbox_init_point?:string;external_reference?:string;collector_id?:number|string;items?:{unit_price:number;quantity:number;currency_id:string}[];shipments?:{cost?:number}};

/** A previous attempt can be recovered only by reading the provider; never repeat an uncertain creation. */
export function recoveredPreferenceMatches(preference:MPPreference,order:PurchaseRecord,merchantId:string):boolean {
  try {
    if(!preference.id||preference.external_reference!==order.id||String(preference.collector_id)!==merchantId||!preference.items?.length)return false;
    let total=0;
    for(const item of preference.items){if(item.currency_id!=="BRL"||!Number.isSafeInteger(item.quantity)||item.quantity<1)return false;total+=brlToCents(item.unit_price)*item.quantity;}
    const freight=brlToCents(preference.shipments?.cost??0);
    return freight===order.shipping_cents&&total+freight===order.total_cents;
  }catch{return false;}
}
export async function recoverStorefrontPreference(order:PurchaseRecord,merchantId:string):Promise<{id:string;url:string}|null>{
  const query=new URLSearchParams({external_reference:order.id,limit:"2"});
  const result=await mpRequest<{elements?:{id?:string}[];total?:number}>(order.store_id,"/checkout/preferences/search?"+query.toString());
  if(result.total!==1||result.elements?.length!==1)return null;
  const id=result.elements[0].id;
  if(typeof id!=="string"||!/^[A-Za-z0-9_-]{1,200}$/.test(id))return null;
  const preference=await mpRequest<MPPreference>(order.store_id,"/checkout/preferences/"+encodeURIComponent(id));
  if(preference.id!==id||!recoveredPreferenceMatches(preference,order,merchantId))return null;
  return {id,url:validMercadoPagoCheckoutUrl(mpMode()==="sandbox"?preference.sandbox_init_point:preference.init_point)};
}

export async function createStorefrontPreference(order: PurchaseRecord): Promise<{id:string;url:string}> {
  let base:string,mode:MpMode;try{base=appBaseUrl();mode=mpMode();}catch{throw new MercadoPagoPreparationError("configuration");}
  let payload:ReturnType<typeof preferencePayload>;try{payload=preferencePayload(order,base);}catch{throw new MercadoPagoPreparationError("payload");}
  const response=await mpRequest<MPPreference>(order.store_id,"/checkout/preferences",{
    method:"POST",
    body:JSON.stringify(payload),
    headers:{"X-Idempotency-Key":order.id},
  });
  if (!response.id) throw new MercadoPagoPreparationError("response");
  const candidate=mode==="sandbox" ? response.sandbox_init_point : response.init_point;
  try{return {id:response.id,url:validMercadoPagoCheckoutUrl(candidate)};}catch{throw new MercadoPagoPreparationError("redirect");}
}

export async function readMerchantPayment(storeId:string,paymentId:string): Promise<MercadoPagoPayment> {
  if (!/^\d{1,24}$/.test(paymentId)) throw new Error("Identificador do pagamento inválido.");
  const payment=await mpRequest<MercadoPagoPayment>(storeId,"/v1/payments/"+paymentId);
  if (String(payment.id)!==paymentId) throw new Error("Retorno de pagamento inconsistente.");
  return payment;
}

export function confirmMerchantPayment(payment: MercadoPagoPayment,order: Pick<PurchaseRecord,"id"|"total_cents">,
  merchantUserId:string,mode:MpMode): number {
  if (!merchantUserId || payment.external_reference!==order.id ||
      String(payment.collector_id)!==merchantUserId ||
      payment.currency_id!=="BRL" ||
      (payment.live_mode!==undefined && payment.live_mode!==(mode==="production")))
    throw new Error("Pagamento não pertence à loja ou está em outro ambiente.");
  const cents=brlToCents(String(payment.transaction_amount));
  if (cents!==order.total_cents) throw new Error("Valor confirmado é diferente do pedido.");
  return cents;
}

/** Foundation for embedded Pix. Not reachable from public routes until a durable attempt
 *  is claimed with exclusive payment mode and stock expiry reconciliation. */
export async function createStorefrontPix(order: PurchaseRecord, document: PixDocument, merchantUserId: string) {
  if (process.env.STOREFRONT_TRANSPARENT_PIX_ENABLED !== "true" || !storefrontFeatureEnabled())
    throw new Error("Checkout Pix em homologação.");
  const mode = mpMode();
  const payload = { ...pixPaymentPayload(order, document, appBaseUrl()), date_of_expiration: new Date(Date.now()+35*60_000).toISOString() };
  const payment = await mpRequest<MercadoPagoPayment & Parameters<typeof pendingPixDisplay>[0]>(
    order.store_id, "/v1/payments", {
      method: "POST",
      body: JSON.stringify(payload),
      headers: { "X-Idempotency-Key": order.id + "-pix" },
    });
  confirmMerchantPayment(payment, order, merchantUserId, mode);
  return pendingPixDisplay(payment);
}

export function transparentPixEnabled() {
  return storefrontFeatureEnabled() && process.env.STOREFRONT_TRANSPARENT_PIX_ENABLED === "true";
}

type PixProviderPayment = MercadoPagoPayment & Parameters<typeof pendingPixDisplay>[0];
/** Recover an uncertain creation by read only; never submit another payment. */
export async function recoverStorefrontPix(order: Pick<PurchaseRecord,"store_id"|"id"|"total_cents">, merchantUserId: string, method:"pix"|"card"="pix") {
  const query = new URLSearchParams({external_reference:order.id, limit:"2"});
  const result = await mpRequest<{results?: {id?:string|number}[];paging?:{total?:number}}>(order.store_id,"/v1/payments/search?"+query);
  if(result.paging?.total!==1 || result.results?.length!==1) return null;
  const id=String(result.results[0].id??"");
  if(!/^\d{1,24}$/.test(id))return null;
  const payment=await mpRequest<PixProviderPayment>(order.store_id,"/v1/payments/"+id);
  if(String(payment.id)!==id || (method==="pix"?payment.payment_method_id!=="pix":!["credit_card","debit_card","prepaid_card"].includes(payment.payment_type_id??"")))return null;
  confirmMerchantPayment(payment,order,merchantUserId,mpMode());
  return payment;
}
