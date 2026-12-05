import type {SupabaseClient} from "@supabase/supabase-js";
import {adminDb} from "../../lib/asaas.server";
import {receiveMercadoPagoWebhook} from "./mp-inbox.server";

import {receiveWithInstalledInbox} from "./mp-webhook-authority.ts";

/**
 * One payment writer: signed durable inbox -> fenced reconciliation -> order settlement.
 * Never route back to synchronous legacy payment confirmation. New checkout may be
 * disabled while notifications for already-created payments still need an ACK.
 * No drain feature flag here: acknowledging a committed inbox event is safe even
 * when the background consumer is temporarily stopped.
 */
export async function receiveMerchantPaymentEvent(db:SupabaseClient,request:Request):Promise<Response>{
  return receiveWithInstalledInbox(db,()=>receiveMercadoPagoWebhook(db,request));
}

export function handleMpWebhook(request:Request):Promise<Response>{
  return receiveMerchantPaymentEvent(adminDb(),request);
}
