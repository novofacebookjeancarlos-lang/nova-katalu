import type {SupabaseClient} from "@supabase/supabase-js";
import {adminDb} from "../../lib/asaas.server";
import {receiveMercadoPagoWebhook} from "./mp-inbox.server";

const retry=()=>new Response(null,{status:503,headers:{"Cache-Control":"no-store"}});

/**
 * One payment writer: signed durable inbox -> fenced reconciliation -> order settlement.
 * Never route back to synchronous legacy payment confirmation. New checkout may be
 * disabled while notifications for already-created payments still need an ACK.
 * No drain feature flag here: acknowledging a committed inbox event is safe even
 * when the background consumer is temporarily stopped.
 */
export async function receiveMerchantPaymentEvent(db:SupabaseClient,request:Request):Promise<Response>{
  try {
    const {data:marker,error}=await db.rpc("storefront_mp_schema_marker");
    if(error||marker!=="felipe-mp-durable-v3")return retry();
    return await receiveMercadoPagoWebhook(db,request);
  } catch {
    return retry();
  }
}

export function handleMpWebhook(request:Request):Promise<Response>{
  return receiveMerchantPaymentEvent(adminDb(),request);
}
