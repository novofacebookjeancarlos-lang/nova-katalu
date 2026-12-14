import {adminDb} from "../../lib/admin-db.server.ts";
import {publicDb} from "../../lib/supabase.ts";
import {verifyMerchantIdentity,verifyMerchantOwner} from "../security-foundation/merchant-owner-session.server.ts";
import {productMediaDeleteStore,validProductMediaKeys} from "./product-media-delete-r2.server.ts";

type Deletion={deleted:string[];blocked:string[];missing:string[]};
type Claim={shop:string|null;lease:string|null;keys:string[];pending:number};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const json=(status:number,body:object)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const idArray=(value:unknown):value is string[]=>Array.isArray(value)&&value.every(x=>typeof x==="string"&&uuid.test(x));
function deletionResult(value:unknown):Deletion|null{
 if(!value||typeof value!=="object")return null;
 const x=value as Partial<Deletion>;
 if(!idArray(x.deleted)||!idArray(x.blocked)||!idArray(x.missing))return null;
 return {deleted:x.deleted,blocked:x.blocked,missing:x.missing};
}
async function cleanupOne(shop:string|null){
 const db=adminDb(),object=await productMediaDeleteStore();
 if(!object)throw Error("PRODUCT_MEDIA_R2_UNAVAILABLE");
 const {data,error}=await db.rpc("claim_deleted_product_media",{shop});
 if(error||!data||!Array.isArray(data.keys)||typeof data.pending!=="number")throw Error("PRODUCT_MEDIA_CLAIM_FAILED");
 const claim=data as Claim;
 if(!claim.shop||!claim.lease||!claim.keys.length)return {pending:claim.pending,processed:0};
 if(!uuid.test(claim.shop)||!uuid.test(claim.lease)||(shop!==null&&claim.shop!==shop))throw Error("PRODUCT_MEDIA_CLAIM_INVALID");
 const keys=validProductMediaKeys(claim.shop,claim.keys);
 let confirmed:readonly string[]=[];
 try{if(keys.length)confirmed=await object(keys);}
 catch{/* Keep durable tombstones. Retry with the already-existing daily cron. */}
 const result=await db.rpc("finish_deleted_product_media",{
  shop:claim.shop,ticket:claim.lease,confirmed:[...confirmed],
 });
 if(result.error||typeof result.data!=="number")throw Error("PRODUCT_MEDIA_FINISH_FAILED");
 return {pending:result.data,processed:confirmed.length};
}
/** Existing daily recovery sweep only; no new paid queue, no polling loop. */
export async function cleanupDeletedProductsScheduled(){
 for(let i=0;i<12;i++){
  const result=await cleanupOne(null);
  if(!result.processed)break;
 }
}
export async function deleteProducts(request:Request){
 const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
 const shop=request.headers.get("x-shop")??"";
 if(!token||!uuid.test(shop))return json(401,{message:"Entre novamente para excluir produtos."});
 const db=adminDb(),merchant=publicDb(token);
 let actor;
 try{
  actor=await verifyMerchantIdentity(db,token);
  if(!actor||!await verifyMerchantOwner(db,merchant,shop,actor))
   return json(403,{message:"Não foi possível confirmar a autorização da loja."});
 }catch{return json(503,{message:"Não foi possível confirmar a sessão."});}
 const length=Number(request.headers.get("content-length")??0);
 if(length>4096)return json(413,{message:"Seleção muito grande."});
 if(!request.body)return json(400,{message:"Seleção inválida."});
 const reader=request.body.getReader(),bytes=new Uint8Array(4096);let cursor=0;
 try{
  for(;;){
   const part=await reader.read();if(part.done)break;
   if(cursor+part.value.byteLength>bytes.length){await reader.cancel();return json(413,{message:"Seleção muito grande."});}
   bytes.set(part.value,cursor);cursor+=part.value.byteLength;
  }
 }catch{return json(400,{message:"Seleção inválida."});}
 let payload:unknown;
 try{payload=JSON.parse(new TextDecoder().decode(bytes.subarray(0,cursor)));}catch{return json(400,{message:"Seleção inválida."});}
 const ids=(payload as {ids?:unknown}|null)?.ids;
 if(!idArray(ids)||ids.length<1||ids.length>50||new Set(ids).size!==ids.length)
  return json(400,{message:"Selecione até 50 produtos por lote."});
 const {data,error}=await db.rpc("merchant_bulk_delete_products",{
  shop,actor:actor.actor,session_id:actor.sessionId,product_ids:ids,
 });
 const result=deletionResult(data);
 if(error||!result)return json(409,{message:"Não foi possível confirmar a exclusão. Atualize a lista antes de repetir."});
 // SQL has committed. Report that result even if R2 is temporarily offline.
 // The outbox survives closing the browser, network loss or a Worker crash.
 let cleanupPending=true;
 try{
  for(let i=0;i<2;i++){
   const cleanup=await cleanupOne(shop);
   cleanupPending=cleanup.pending>0;
   if(!cleanupPending||!cleanup.processed)break;
  }
 }catch{/* Do not return a false SQL failure after its transaction committed. */}
 return json(200,{...result,cleanupPending});
}
