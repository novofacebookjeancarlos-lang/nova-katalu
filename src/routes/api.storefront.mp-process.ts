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
  if(!/^[A-Za-z0-9_-]{32,128}$/.test(expected))return false;
  const a=Buffer.from(expected,"utf8"),b=Buffer.from(supplied,"utf8");
  return a.length===b.length&&timingSafeEqual(a,b);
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
