import { discountedLines } from "../../lib/discount-allocation.ts";
import { getMerchantProviderToken } from "../commerce/provider-token.server.ts";
import { brlToCents, validMercadoPagoCheckoutUrl } from "./contracts.ts";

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
  currency_id?: string; live_mode?: boolean; date_last_updated?: string;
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

export class MercadoPagoHttpError extends Error {
  readonly status:number;
  constructor(status:number){super("Mercado Pago indisponível (HTTP "+status+").");this.name="MercadoPagoHttpError";this.status=status;}
}

async function mpRequest<T>(storeId: string,path: string,init?: RequestInit): Promise<T> {
  const token=await getMerchantProviderToken(storeId,"mercadopago");
  const response=await fetch("https://api.mercadopago.com"+path,{
    ...init,
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
    headers:{
      Authorization:"Bearer "+token,
      "Content-Type":"application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) throw new MercadoPagoHttpError(response.status);
  return response.json() as Promise<T>;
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
  const base=appBaseUrl();
  const mode=mpMode();
  const response=await mpRequest<MPPreference>(order.store_id,"/checkout/preferences",{
    method:"POST",
    body:JSON.stringify(preferencePayload(order,base)),
    headers:{"X-Idempotency-Key":order.id},
  });
  if (!response.id) throw new Error("Mercado Pago não devolveu o identificador da preferência.");
  const candidate=mode==="sandbox" ? response.sandbox_init_point : response.init_point;
  return {id:response.id,url:validMercadoPagoCheckoutUrl(candidate)};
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
