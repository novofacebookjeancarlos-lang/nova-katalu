import {timingSafeEqual} from "node:crypto";
import {z} from "zod";
import {adminDb} from "../../lib/asaas.server";
import {mediaStore} from "../../lib/r2.server";
import {catalogPhotoKey} from "../merchant-ai/catalog-image";
import {operationalDecision} from "../commerce/operational-authority.server.ts";
import {bulkEnabled,runBulkItem,approveBulkItem,maintainBulkQueue,privateKey,type Batch} from "./bulk-worker.server";
const id=z.string().uuid();
const kind=z.enum(["photo","description"]);
const selection={kind,products:z.array(id).min(1).max(5).refine(x=>new Set(x).size===x.length)};
const input=z.discriminatedUnion("op",[
 z.object({op:z.literal("state")}),
 z.object({op:z.literal("quote"),...selection}),
 z.object({op:z.literal("reserve"),...selection,batch:id,prompt:z.string().trim().min(1).max(500),capEach:z.number().int().positive(),version:z.string().max(200)}),
 z.object({op:z.literal("process"),batch:id}),
 z.object({op:z.literal("apply"),item:id}),
 z.object({op:z.literal("discard"),batch:id,item:id.optional()})
]);
const reply=(body:object,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
async function context(request:Request){
 const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];if(!token)return null;
 const db=adminDb();const {data:auth,error}=await db.auth.getUser(token);
 if(error||!auth.user?.email_confirmed_at)return null;
 const {data:shop,error:shopError}=await db.from("stores").select("id").eq("owner_id",auth.user.id).maybeSingle();
 if(shopError||!shop)return null;
 const allowed=await operationalDecision(db,shop.id,"ai.bulk");
 return {db,shop:shop.id,actor:auth.user.id,allowed:allowed.allowed&&bulkEnabled()};
}
type Context=NonNullable<Awaited<ReturnType<typeof context>>>;
async function state(ctx:Context){
 const {db,shop,allowed}=ctx;
 const batches=await db.from("ai_bulk_batches").select("id,kind,prompt,cap_each,created_at").eq("store_id",shop).order("created_at",{ascending:false}).limit(20);
 if(batches.error)throw batches.error;
 const batchIds=(batches.data??[]).map(b=>b.id);
 const items=batchIds.length?await db.from("ai_bulk_items").select("id,batch_id,product_id,state,original,result_text,expires_at").eq("store_id",shop).in("batch_id",batchIds).order("created_at"):{data:[],error:null};
 if(items.error)throw items.error;
 const turns=items.data?.length?await db.from("ai_turns").select("id,state,free_credits,paid_credits,reserved_credits").eq("store_id",shop).in("id",items.data.map(i=>i.id)):{data:[],error:null};
 if(turns.error)throw turns.error;
 const products=allowed?await db.from("products").select("id,name,photos").eq("store_id",shop).order("name").limit(500):{data:[],error:null};
 if(products.error)throw products.error;
 return {allowed,products:(products.data??[]).map(p=>({id:p.id,name:p.name,photoEligible:p.photos.length>0&&p.photos.length<5&&p.photos.some((url:string)=>catalogPhotoKey(url,shop))})),
  batches:(batches.data??[]).map(b=>({...b,items:(items.data??[]).filter(i=>i.batch_id===b.id).map(i=>{
   const turn=turns.data?.find(t=>t.id===i.id);
   return {id:i.id,productId:i.product_id,name:i.original.name,state:i.state,resultText:allowed&&i.state==="review"?i.result_text:null,
    originalText:allowed?i.original.description:null,expiresAt:i.expires_at,used:(turn?.free_credits??0)+(turn?.paid_credits??0),reserved:turn?.state==="reserved"?turn.reserved_credits:0};
  })}))};
}
const messages:Record<string,string>={AI_ACCESS:"Upgrade ou IA não habilitado para esta loja.",AI_CREDITS:"Créditos insuficientes para reservar o lote inteiro.",AI_QUOTE_CHANGED:"O orçamento mudou. Consulte novamente.",AI_BUSY:"Existe um lote ou solicitação em processamento ou conciliação.",AI_LIMIT:"Limite temporário atingido. Máximo de cinco produtos por lote.",AI_STALE:"O produto mudou ou a prévia expirou. Nenhuma alteração foi aplicada.",AI_TARGET:"Selecione produtos válidos da sua loja, com foto original e espaço para uma nova imagem."};
export async function bulkPost(request:Request){
 try{
  const ctx=await context(request);if(!ctx)return reply({message:"Entre na conta."},401);
  if(Number(request.headers.get("content-length"))>16000)return reply({message:"Solicitação inválida."},413);
  const reader=request.body?.getReader();if(!reader)return reply({message:"Solicitação inválida."},400);
  const chunks:Uint8Array[]=[];let size=0;for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>16000){await reader.cancel();return reply({message:"Solicitação inválida."},413);}chunks.push(part.value);}
  const raw=Buffer.concat(chunks).toString("utf8");
  const parsed=input.safeParse(JSON.parse(raw));if(!parsed.success)return reply({message:"Solicitação inválida."},400);
  const data=parsed.data,{db,shop,actor}=ctx;
  const call=async(name:string,args:object)=>{const {data,error}=await db.rpc(name,args);if(error)throw Error(error.message);return data;};
  if(data.op==="state")return reply(await state(ctx));
  if(data.op==="discard"){await call("ai_bulk_discard",{shop,actor,batch:data.batch,item_id:data.item??null});return reply(await state(ctx));}
  if(!ctx.allowed)return reply({message:messages.AI_ACCESS},403);
  if(data.op==="quote"||data.op==="reserve"){
   const {data:products,error}=await db.from("products").select("id,photos").eq("store_id",shop).in("id",data.products);
   if(error||products?.length!==data.products.length||data.kind==="photo"&&products.some(p=>p.photos.length>=5||!p.photos.some((u:string)=>catalogPhotoKey(u,shop))))throw Error("AI_TARGET");
   if(data.op==="quote")return reply(await call("finance_ai_bulk_quote",{shop,actor,operation:data.kind,quantity:data.products.length}));
   await call("finance_ai_bulk_reserve",{shop,actor,batch:data.batch,operation:data.kind,content:data.prompt,product_ids:data.products,expected_cap:data.capEach,expected_version:data.version});
  }
  if(data.op==="process"){
   const {data:batch,error}=await db.from("ai_bulk_batches").select("id,store_id,actor_id,kind,prompt,cap_each").eq("id",data.batch).eq("store_id",shop).eq("actor_id",actor).maybeSingle();
   if(error||!batch)throw Error("AI_NOT_FOUND");await runBulkItem(db,batch as Batch);
  }
  if(data.op==="apply")await approveBulkItem(db,shop,actor,data.item);
  return reply(await state(ctx));
 }catch(e){return reply({message:e instanceof Error?messages[e.message]??"Operação indisponível ou em conciliação. Consulte o lote.":"Operação indisponível."},409);}
}
export async function bulkPreview(request:Request){
 try{
  const ctx=await context(request);if(!ctx?.allowed)return reply({message:"Acesso indisponível."},403);
  const item=id.safeParse(new URL(request.url).searchParams.get("item"));if(!item.success)return reply({message:"Prévia indisponível."},404);
  const {data,error}=await ctx.db.from("ai_bulk_items").select("state,expires_at").eq("id",item.data).eq("store_id",ctx.shop).maybeSingle();
  if(error||data?.state!=="review"||Date.parse(data.expires_at??"")<=Date.now())return reply({message:"Prévia expirada."},404);
  const storage=mediaStore();if(!storage)return reply({message:"Armazenamento indisponível."},503);
  const image=await storage(privateKey(ctx.shop,item.data));
  if(!image.ok||image.headers.get("content-type")!=="image/webp")return reply({message:"Prévia indisponível."},404);
  return new Response(image.body,{headers:{"Content-Type":"image/webp","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return reply({message:"Prévia indisponível."},503);}
}
export async function bulkJob(request:Request){
 const expected=Buffer.from(process.env.BULK_AI_JOB_TOKEN??""),provided=Buffer.from(request.headers.get("x-bulk-ai-job-token")??"");
 if(expected.length<24||expected.length!==provided.length||!timingSafeEqual(expected,provided))return new Response(null,{status:401});
 try{await maintainBulkQueue(adminDb());return reply({ok:true});}catch{return reply({message:"Fila em conciliação."},503);}
}
