import type { SupabaseClient } from "@supabase/supabase-js";
import { mpMode, storefrontFeatureEnabled } from "./mercadopago.server.ts";
import { providerEnvironment } from "../commerce/oauth-providers.server.ts";
export type CheckoutStore = { id:string; published:Record<string,unknown>|null; sales_mode:string; suspended_at:string|null };
export type CheckoutAvailability = { enabled:boolean; deliveryReady:boolean; pickup:boolean; shipping:boolean };
const unavailable:CheckoutAvailability={enabled:false,deliveryReady:false,pickup:false,shipping:false};
/** Canonical public billing policy handles personalized trials, courtesy, grace and account blocks. */
export async function checkoutAvailability(db:SupabaseClient,store:CheckoutStore,env:NodeJS.ProcessEnv=process.env):Promise<CheckoutAvailability>{
 if(!storefrontFeatureEnabled(env)||!store.published||store.suspended_at||store.sales_mode!=="storefront")return unavailable;
 const environment=mpMode(env);
 const [access,runtime,connections]=await Promise.all([
  db.rpc("store_access_allowed",{shop:store.id}),
  db.from("storefront_checkout_runtime").select("enabled,environment").eq("singleton",true).single(),
  db.from("commerce_connections").select("provider,environment,provider_user_id").eq("store_id",store.id),
 ]);
 if(access.error||access.data!==true||runtime.error||connections.error||!runtime.data?.enabled||runtime.data.environment!==environment)return unavailable;
 const connected=(provider:"mercadopago"|"melhorenvio")=>(connections.data??[]).some(c=>c.provider===provider&&c.environment===environment&&typeof c.provider_user_id==="string"&&!!c.provider_user_id);
 if(!connected("mercadopago"))return unavailable;
 const settings=store.published.settings as Record<string,unknown>|undefined;
 const pickup=settings?.allowPickup===true;
 let shipping=false;
 if(env.ME_FULFILLMENT_ENABLED==="true"&&connected("melhorenvio")&&typeof settings?.originPostalCode==="string"&&/^\d{8}$/.test(settings.originPostalCode)){
  try{shipping=providerEnvironment("melhorenvio",env)===environment;}catch{shipping=false;}
 }
 return {enabled:true,deliveryReady:pickup||shipping,pickup,shipping};
}
