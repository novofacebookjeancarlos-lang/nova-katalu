import {createFileRoute} from "@tanstack/react-router";
import {adminDb} from "../lib/asaas.server";
import {receiveMercadoPagoWebhook} from "../features/storefront-checkout/mp-inbox.server";
import {receiveLegacyMercadoPagoWebhook} from "../features/storefront-checkout/mp-legacy.server";

const retry=()=>new Response(null,{status:503,headers:{"Cache-Control":"no-store"}});
/**
 * Explicit reversible schema transition:
 * legacy processes synchronously and ACKs only after DB settlement;
 * durable mode ACKs only after the *installed* inbox commits.
 * Never fall back to legacy if a durable write fails.
 */
export const Route=createFileRoute("/api/storefront/mp-webhook")({
 server:{handlers:{POST:async({request})=>{
   const db=adminDb();
   if(process.env.MP_DURABLE_EVENTS_ENABLED!=="true")
     return receiveLegacyMercadoPagoWebhook(db,request);
   if(process.env.MP_DURABLE_DRAIN_ENABLED!=="true")return retry();
   const {data:marker,error}=await db.rpc("storefront_mp_schema_marker");
   if(error||marker!=="felipe-mp-durable-v3")return retry();
   return receiveMercadoPagoWebhook(db,request);
 }}},
});
