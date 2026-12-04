import { createFileRoute } from "@tanstack/react-router";
import { adminDb } from "../lib/asaas.server";
import { transparentPixEnabled } from "../features/storefront-checkout/mercadopago.server";
import { checkoutAvailability } from "../features/storefront-checkout/availability.server";
export const Route=createFileRoute("/api/storefront/status")({
 server:{handlers:{GET:async({request})=>{
  const headers={"Cache-Control":"no-store"};
  const off=()=>Response.json({enabled:false,deliveryReady:false},{headers});
  const slug=new URL(request.url).searchParams.get("slug")??"";
  if(!/^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])$/.test(slug))return off();
  try{
   const db=adminDb();
   const {data:store,error}=await db.from("stores").select("id,published,sales_mode,suspended_at").eq("slug",slug).maybeSingle();
   if(error||!store)return off();
   const {enabled,deliveryReady}=await checkoutAvailability(db,store);
   return Response.json({enabled,deliveryReady,pixEnabled:enabled&&transparentPixEnabled()},{headers});
  }catch{return off();}
 }}},
});
