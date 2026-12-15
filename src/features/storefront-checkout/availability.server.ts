import type { SupabaseClient } from "@supabase/supabase-js";
import { mpMode, storefrontFeatureEnabled } from "./mercadopago.server.ts";
import { providerEnvironment } from "../commerce/oauth-providers.server.ts";
import {operationalDecision} from "../commerce/operational-authority.server.ts";

export type CheckoutStore = {
  id:string; published:Record<string,unknown>|null;
  sales_mode:string; suspended_at:string|null; checkout_delivery_mode?:string|null;
};
export type CheckoutAvailability = {
  enabled:boolean; deliveryReady:boolean; pickup:boolean; shipping:boolean; manualDelivery?:boolean;
};
export type CheckoutDiagnostic = CheckoutAvailability & { blockers:string[]; notices:string[] };
const unavailable:CheckoutAvailability={enabled:false,deliveryReady:false,pickup:false,shipping:false};
const blocked=(message:string):CheckoutDiagnostic=>({...unavailable,blockers:[message],notices:[]});

/**
 * One canonical availability check with an owner-only diagnostic view.
 * Public storefront routes must return only the availability booleans.
 */
export async function checkoutDiagnostic(
  db:SupabaseClient,store:CheckoutStore,env:NodeJS.ProcessEnv=process.env,
):Promise<CheckoutDiagnostic>{
  if(!storefrontFeatureEnabled(env))
    return blocked("Novas vendas estão desativadas na plataforma. Os pagamentos já iniciados continuam em conciliação.");
  if(store.suspended_at)
    return blocked("A loja está suspensa. Consulte o suporte da plataforma.");
  if(store.sales_mode!=="storefront")
    return blocked("Selecione Loja Virtual para habilitar pagamentos online.");
  if(store.checkout_delivery_mode==="whatsapp")
    return blocked("A loja está configurada para finalizar pedidos pelo WhatsApp.");
  if(!store.published)
    return blocked("Publique a loja antes de receber pagamentos.");
  let environment:string;
  try { environment=mpMode(env); }
  catch { return blocked("O ambiente do Mercado Pago não está configurado corretamente."); }

  const [access,runtime,connections]=await Promise.all([
    operationalDecision(db,store.id,"storefront.checkout"),
    db.from("storefront_checkout_runtime").select("enabled,environment").eq("singleton",true).single(),
    db.from("commerce_connections").select("provider,environment,provider_user_id").eq("store_id",store.id),
  ]);
  if(!access.allowed)return blocked("A autoridade comercial ainda não liberou o checkout desta loja.");
  if(runtime.error||!runtime.data)return blocked("Não foi possível consultar a ativação do checkout.");
  if(!runtime.data.enabled)
    return blocked("Novas vendas estão temporariamente desativadas. Pagamentos anteriores continuam em conciliação.");
  if(runtime.data.environment!==environment)
    return blocked("O ambiente de pagamentos da loja não confere com o ambiente da plataforma.");
  if(connections.error)return blocked("Não foi possível consultar as integrações conectadas.");

  const connected=(provider:"mercadopago"|"melhorenvio")=>(connections.data??[])
    .some(c=>c.provider===provider&&c.environment===environment&&
      typeof c.provider_user_id==="string"&&!!c.provider_user_id);
  if(!connected("mercadopago"))
    return blocked("Conecte uma conta Mercado Pago no mesmo ambiente da loja.");

  const settings=(store.published.settings??{}) as Record<string,unknown>;
  const manualDelivery=store.checkout_delivery_mode==="payment_only";
  const requiresShipping=store.checkout_delivery_mode==="payment_and_shipping";
  const pickup=manualDelivery||settings.allowPickup===true;
  const cep=typeof settings.originPostalCode==="string"&&/^\d{8}$/.test(settings.originPostalCode);
  let shipping=false;
  if(!manualDelivery&&env.ME_FULFILLMENT_ENABLED==="true"&&connected("melhorenvio")&&cep){
    try{shipping=providerEnvironment("melhorenvio",env)===environment;}catch{shipping=false;}
  }
  const blockers:string[]=[];
  const notices:string[]=[];
  if(requiresShipping&&!shipping){
    blockers.push("Conecte o Melhor Envio e publique o CEP de origem para habilitar este modo.");
  } else if(!manualDelivery&&!pickup&&!shipping){
    blockers.push("Habilite retirada ou configure Melhor Envio e um CEP de origem válido para receber pedidos.");
  }
  if(!manualDelivery&&!shipping){
    if(env.ME_FULFILLMENT_ENABLED!=="true")notices.push("Frete por transportadora ainda não está habilitado na plataforma.");
    else if(!connected("melhorenvio"))notices.push("Conecte a conta Melhor Envio para calcular frete.");
    else if(!cep)notices.push("Informe e publique um CEP de origem de 8 dígitos.");
    else notices.push("Confira o ambiente de homologação da conta Melhor Envio.");
  } else if(shipping) notices.push("O frete também exige peso e dimensões válidos para cada produto.");
  notices.push("Conta Mercado Pago conectada: utilize Testar conexão para verificar a autorização atual.");
  return {enabled:true,deliveryReady:(!requiresShipping||shipping)&&(pickup||shipping||manualDelivery),pickup,shipping,...(manualDelivery?{manualDelivery:true}:{}),blockers,notices};
}
/** Public routes deliberately do not expose tenant billing or provider details. */
export async function checkoutAvailability(
  db:SupabaseClient,store:CheckoutStore,env:NodeJS.ProcessEnv=process.env,
):Promise<CheckoutAvailability>{
  const diagnostic=await checkoutDiagnostic(db,store,env);
  return {enabled:diagnostic.enabled,deliveryReady:diagnostic.deliveryReady,
    pickup:diagnostic.pickup,shipping:diagnostic.shipping,...(diagnostic.manualDelivery?{manualDelivery:true}:{})};
}
