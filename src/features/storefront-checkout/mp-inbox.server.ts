import {createHash} from "node:crypto";
import type {SupabaseClient} from "@supabase/supabase-js";
import {readBoundedJson,RequestBodyTooLarge} from "../../lib/bounded-json.server";
import {mpMode} from "./mercadopago.server";
import {validateMercadoPagoWebhook} from "./webhook-security.server";

const response=(status:number)=>new Response(null,{status,headers:{"Cache-Control":"no-store"}});
type MpNotification={type?:unknown;user_id?:unknown;live_mode?:unknown;data?:{id?:unknown}};
// MP signs payment ID/request ID/timestamp, not merchant ID or environment in body.
// Both untrusted hints are verified against provider GET by the fenced consumer.
/** No external provider call here. ACK exactly when the signed event is persisted. */
export async function receiveMercadoPagoWebhook(db:SupabaseClient,request:Request):Promise<Response>{
  const signature=request.headers.get("x-signature");
  const requestId=request.headers.get("x-request-id");
  if(!signature||!requestId)return response(401);
  let body:MpNotification;
  try {body=(await readBoundedJson(request)??{}) as MpNotification;}
  catch(error){return response(error instanceof RequestBodyTooLarge?413:400);}
  const url=new URL(request.url);
  const pathPaymentId=url.searchParams.get("data.id");
  if(pathPaymentId!=null&&body?.data?.id!=null&&pathPaymentId!==String(body.data.id))
    return response(400);
  const paymentId=String(pathPaymentId??body?.data?.id??"");
  const topic=String(url.searchParams.get("type")??body?.type??"");
  if(!validateMercadoPagoWebhook(signature,requestId,paymentId,process.env.MP_WEBHOOK_SECRET))
    return response(401);
  // Topic is not covered by Mercado Pago's HMAC. A signed numeric payment ID
  // MUST be enqueued and verified with a provider GET, regardless of this hint.
  void topic;
  const merchantId=String(body?.user_id??"");
  if(!/^\d{1,24}$/.test(paymentId)||!/^\d{1,24}$/.test(merchantId))
    return response(400);
  let environment:"sandbox"|"production";
  try{environment=mpMode();} // only the server-approved environment may enqueue
  catch{return response(503);}
  const deliveryHash=createHash("sha256")
    .update(["mp","payment",environment,merchantId,paymentId,requestId].join(":")).digest("hex");
  try{
    const {data,error}=await db.rpc("storefront_mp_enqueue",{
      p_environment:environment,p_merchant_id:merchantId,
      p_payment_id:paymentId,p_delivery_hash:deliveryHash,
    });
    // PostgreSQL bigint is often represented as a string by PostgREST.
    // Never reject a committed enqueue just because of its JSON representation.
    if(error||!(typeof data==="number"&&Number.isSafeInteger(data)&&data>0) &&
      !(typeof data==="string"&&/^[1-9][0-9]*$/.test(data)))
      return response(503);
    return response(200);
  }catch{return response(503);}
}
