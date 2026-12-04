import {timingSafeEqual} from "node:crypto";
import {createFileRoute} from "@tanstack/react-router";
import {adminDb} from "../lib/asaas.server";
import {reconcileMerchantPaymentNotifications} from "../features/storefront-checkout/mp-reconcile.server";

const reply=(status:number,message:string)=>Response.json({message},{
  status,headers:{"Cache-Control":"private, no-store"},
});
/** Only callable by a separately authorized scheduler/worker after coordinator review. */
function authorized(request:Request){
  const expected=process.env.MP_RECONCILE_JOB_SECRET??"";
  const supplied=request.headers.get("x-mp-reconcile-secret")??"";
  if(expected.length<32||supplied.length!==expected.length)return false;
  return timingSafeEqual(Buffer.from(expected,"utf8"),Buffer.from(supplied,"utf8"));
}
export const Route=createFileRoute("/api/storefront/mp-process")({
 server:{handlers:{POST:async({request})=>{
   if(!authorized(request))return reply(401,"Operação não autorizada.");
   try{
     const result=await reconcileMerchantPaymentNotifications(adminDb(),10);
     return Response.json(result,{headers:{"Cache-Control":"private, no-store"}});
   }catch{
     return reply(503,"Conciliação temporariamente indisponível.");
   }
 }}},
});
