import {adminDb} from "../../lib/asaas.server";
import {cardMerchant} from "./embedded-card.server";
import {transparentPixEnabled} from "./mercadopago.server";
import {checkoutAvailability} from "./availability.server";

/** Public readiness exposes no private provider account or entitlement identifiers. */
export async function handlePublicCheckoutStatus(request:Request):Promise<Response> {
  const headers={"Cache-Control":"no-store"};
  const off=()=>Response.json({enabled:false,deliveryReady:false},{headers});
  const slug=new URL(request.url).searchParams.get("slug")??"";
  if(!/^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])$/.test(slug))return off();
  try{
   const db=adminDb();
   const {data:store,error}=await db.from("stores").select("id,published,sales_mode,suspended_at").eq("slug",slug).maybeSingle();
   if(error||!store)return off();
   const {enabled,deliveryReady}=await checkoutAvailability(db,store);
   const card=enabled?await cardMerchant(db,store.id):null;
   return Response.json({enabled,deliveryReady,pixEnabled:enabled&&transparentPixEnabled(),cardPublicKey:card?.publicKey??null},{headers});
  }catch{return off();}
}
