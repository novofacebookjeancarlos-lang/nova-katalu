import type {SupabaseClient} from "@supabase/supabase-js";
type MerchantSession={db:SupabaseClient;actor:string};
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const reply=(status:number,data:object)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
async function rpc(db:SupabaseClient,name:string,args:Record<string,unknown>){
 const {data,error}=await db.rpc(name,args);
 if(error)throw Error("LIFETIME_RPC_UNAVAILABLE");
 return data;
}
export async function lifetimeStatusResponse(session:MerchantSession|null){
 if(!session)return reply(401,{message:"Confirme seu e-mail e entre na conta."});
 return reply(200,{selection:await rpc(session.db,"merchant_lifetime_status",{p_actor:session.actor})});
}
export async function lifetimeRequestResponse(session:MerchantSession,mode:unknown){
 if(mode!=="catalog"&&mode!=="storefront")return reply(400,{message:"Escolha Catálogo ou Loja virtual."});
 return reply(200,{selection:await rpc(session.db,"merchant_lifetime_request",{p_actor:session.actor,p_mode:mode})});
}
export async function lifetimeApprovalResponse(db:SupabaseClient,actor:string,proof:{p_session:string;p_exp:number},body:Record<string,unknown>){
 if(typeof body.storeId!=="string"||!uuid.test(body.storeId)||typeof body.reason!=="string"||body.reason.trim().length<8||body.reason.length>240)
  return reply(400,{message:"Informe a loja e o motivo da liberação."});
 return reply(200,{grantId:await rpc(db,"control_lifetime_approve_verified",{...proof,p_actor:actor,p_store:body.storeId,p_reason:body.reason.trim()})});
}
