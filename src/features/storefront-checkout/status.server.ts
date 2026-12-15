import {adminDb} from "../../lib/asaas.server";
import {cardMerchant} from "./embedded-card.server";
import {transparentPixEnabled} from "./mercadopago.server";
import {checkoutAvailability} from "./availability.server";
import {unavailableCheckoutStatus} from "./status-contract";

/** Public readiness exposes no private provider account or entitlement identifiers. */
export async function handlePublicCheckoutStatus(request:Request):Promise<Response> {
  const headers={"Cache-Control":"no-store"};
  const off=()=>Response.json(unavailableCheckoutStatus,{headers});
  const slug=new URL(request.url).searchParams.get("slug")??"";
  if(!/^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])$/.test(slug))return off();
  try{
   const db=adminDb();
   const {data:store,error}=await db.from("stores").select("id,published,sales_mode,suspended_at,checkout_delivery_mode").eq("slug",slug).maybeSingle();
   if(error||!store)return off();
   const {enabled,deliveryReady,pickup,shipping,manualDelivery}=await checkoutAvailability(db,store);
   const canPay=enabled&&deliveryReady;
   const card=canPay?await cardMerchant(db,store.id):null;
   return Response.json({
     enabled,deliveryReady,pickup,shipping,...(manualDelivery?{manualDelivery:true}:{}),
     pixEnabled:canPay&&transparentPixEnabled(),
     cardPublicKey:card?.publicKey??null,
   },{headers});
  }catch{return off();}
}
