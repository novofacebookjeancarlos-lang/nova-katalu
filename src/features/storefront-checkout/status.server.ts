import {adminDb} from "../../lib/asaas.server";
import {cardMerchant,transparentCardEnabled} from "./embedded-card.server";
import {transparentPixEnabled} from "./mercadopago.server";
import {checkoutAvailability} from "./availability.server";
import {unavailableCheckoutStatus,type PublicCheckoutStatus} from "./status-contract";
import {createTtlCache} from "../../lib/ttl-cache";

// Readiness rarely changes; 45s keeps the 5+ queries per visit down to ~1 per store per isolate.
const statusCache=createTtlCache<PublicCheckoutStatus>(45_000,300);

/** Public readiness exposes no private provider account or entitlement identifiers. */
export async function handlePublicCheckoutStatus(request:Request):Promise<Response> {
  const headers={"Cache-Control":"no-store"};
  const off=()=>Response.json(unavailableCheckoutStatus,{headers});
  const slug=new URL(request.url).searchParams.get("slug")??"";
  if(!/^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])$/.test(slug))return off();
  try{
   const load = async (): Promise<PublicCheckoutStatus> => {
    const db=adminDb();
    const {data:store,error}=await db.from("stores").select("id,published,sales_mode,suspended_at").eq("slug",slug).maybeSingle();
    // Throwing keeps failures and unknown stores out of the cache; the catch below answers "off".
    if(error||!store)throw new Error("status_unavailable");
    const {enabled,deliveryReady,pickup,shipping}=await checkoutAvailability(db,store);
    const canPay=enabled&&deliveryReady;
    const card=canPay?await cardMerchant(db,store.id):null;
    return {
     enabled,deliveryReady,pickup,shipping,
     pixEnabled:canPay&&transparentPixEnabled(),
     cardPublicKey:card?.publicKey??null,
    };
   };
   const body = request.headers.has("authorization") ? await load() : await statusCache.get(slug, load,
     status => status.enabled && (!status.deliveryReady || !transparentCardEnabled() || status.cardPublicKey !== null));
   return Response.json(body,{headers});
  }catch{return off();}
}
