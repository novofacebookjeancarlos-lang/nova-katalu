import type {SupabaseClient} from "@supabase/supabase-js";
import {aiAvailable,askAssistant,assistantBudget,generateImage} from "../merchant-ai/provider.server";
import {catalogPhotoKey} from "../merchant-ai/catalog-image";
import {mediaStore} from "../../lib/r2.server";
import {matchesImageSignature,maxImageBytes} from "../../lib/image-types";
import {operationalDecision} from "../commerce/operational-authority.server.ts";

import {isFeatureVisible} from "../../lib/product-scope.ts";
export const bulkEnabled=()=>isFeatureVisible("bulk_ai")&&process.env.KATALU_BULK_AI_ENABLED==="true"&&aiAvailable();
export type Batch={id:string;store_id:string;actor_id:string;kind:"photo"|"description";prompt:string;cap_each:number};
type Original={name:string;description:string;photos:string[];category_id:string|null;price_cents:number;visible:boolean};
type Item={id:string;store_id:string;batch_id:string;product_id:string;original:Original;state:string;expires_at:string|null};
export const privateKey=(shop:string,id:string)=>"vitrina-bulk-ai/"+shop+"/"+id+".webp";
export const publicKey=(shop:string,id:string)=>"vitrina-media/"+shop+"/product/"+id+".webp";
async function rpc(db:SupabaseClient,name:string,args:object){
 const {data,error}=await db.rpc(name,args);if(error)throw Error(error.message);return data;
}
export async function runBulkItem(db:SupabaseClient,batch:Batch){
 if(!bulkEnabled())throw Error("AI_DISABLED");
 if(!(await operationalDecision(db,batch.store_id,"ai.bulk")).allowed)throw Error("AI_ACCESS");
 const item=await rpc(db,"ai_bulk_claim",{shop:batch.store_id,actor:batch.actor_id,batch:batch.id}) as Item|null;
 if(!item)return;
 let model:string|null=null,usage:object={},answer:string|null=null,key:string|null=null;
 let providerAttempted=false;
 const report=(m:string,u:object)=>{model=m;usage=u;};
 const finish=(ok:boolean)=>rpc(db,"finance_ai_bulk_settle",{shop:batch.store_id,item_id:item.id,ok,answer,object_key:key,model_name:model,model_usage:usage});
 try{
  const {data:product,error}=await db.from("products").select("id,name,description,photos,category_id,price_cents,visible").eq("store_id",batch.store_id).eq("id",item.product_id).maybeSingle();
  if(error||!product)throw Error("AI_TARGET");
  const original=item.original;
  if(product.name!==original.name||product.description!==original.description||product.category_id!==original.category_id||
    product.price_cents!==original.price_cents||product.visible!==original.visible||JSON.stringify(product.photos)!==JSON.stringify(original.photos))throw Error("AI_STALE");
  const {data:shop,error:shopError}=await db.from("stores").select("slug,draft").eq("id",batch.store_id).single();
  if(shopError||!shop)throw Error("AI_ACCESS");
  const brand={name:String(shop.draft?.name||shop.slug).slice(0,120),segment:String(shop.draft?.segment??"").slice(0,120),accent:String(shop.draft?.accent??"").slice(0,120)};
  if(batch.kind==="photo"){
   const imageModel=process.env.KATALU_AI_IMAGE_MODEL||"gpt-image-2.5-sunburst";
   if(!["gpt-image-2.5-sunburst","gpt-image-2.6-sunburst"].includes(imageModel))throw Error("AI_MODEL");
   if(!original.photos.some(p=>catalogPhotoKey(p,batch.store_id)))throw Error("AI_REFERENCE_REQUIRED");
   providerAttempted=true;
   const result=await generateImage(batch.store_id,item.id,"product",batch.prompt,brand,[{id:item.product_id,name:original.name,category:"",photos:original.photos.slice(0,3)}],[],report,true);
   key=result.key;answer=result.reply;model=result.model;usage=result.usage;
  }else{
   if((process.env.KATALU_AI_TEXT_MODEL||"gpt-6-luna")!=="gpt-6-luna")throw Error("AI_MODEL");
   const input={prompt:"Proponha exclusivamente a alteração da descrição deste produto (update_product, target_id fornecido). Deixe todos os demais campos nulos. Não invente características, benefícios, estoque ou preços. Pedido do lojista: "+batch.prompt,
    context:{brand,products:[{id:item.product_id,name:original.name,description:original.description.slice(0,3000)}],actions:{products:[{id:item.product_id,name:original.name}]}},history:[]};
   if(assistantBudget(input,0).input_budget>16000)throw Error("AI_LIMIT");
   providerAttempted=true;
   const result=await askAssistant(input,[],report);model=result.model;usage=result.usage;
   const p=result.proposal;
   if(p?.action!=="update_product"||p.target_id!==item.product_id||!p.description||p.description.length>3000||p.name!==null||p.price_cents!==null||p.visible!==null)throw Error("AI_OUTPUT");
   answer=p.description;
  }
 }catch{
  // Unknown provider response is not retried or silently settled as a known zero-cost failure.
  if(providerAttempted&&!Object.keys(usage).length){
   const {error}=await db.from("ai_bulk_items").update({state:"uncertain"}).eq("store_id",batch.store_id).eq("id",item.id).eq("state","running");
   if(error)throw error;return;
  }
  await finish(false);return;
 }
 // If commit is ambiguous, leave running for reconciliation. Never repeat provider call.
 await finish(true);
}
export async function approveBulkItem(db:SupabaseClient,shop:string,actor:string,id:string){
 const {data:item,error}=await db.from("ai_bulk_items").select("id,state,expires_at,batch_id").eq("store_id",shop).eq("id",id).maybeSingle();
 if(error||!item)throw Error("AI_NOT_FOUND");
 if(item.state==="applied")return;
 if(item.state!=="review"||Date.parse(item.expires_at??"")<=Date.now())throw Error("AI_STALE");
 const {data:batch,error:batchError}=await db.from("ai_bulk_batches").select("kind,actor_id").eq("store_id",shop).eq("id",item.batch_id).single();
 if(batchError||batch?.actor_id!==actor)throw Error("AI_ACCESS");
 if(batch.kind==="photo"){
  const storage=mediaStore();if(!storage)throw Error("AI_STORAGE");
  const source=await storage(privateKey(shop,id));if(!source.ok||source.headers.get("content-type")!=="image/webp")throw Error("AI_STORAGE");
  const reader=source.body?.getReader();if(!reader)throw Error("AI_STORAGE");
  const chunks:Uint8Array[]=[];let total=0;for(;;){const part=await reader.read();if(part.done)break;total+=part.value.length;if(total>maxImageBytes){await reader.cancel();throw Error("AI_STORAGE");}chunks.push(part.value);}
  const bytes=new Uint8Array(Buffer.concat(chunks));
  if(!matchesImageSignature("image/webp",bytes))throw Error("AI_STORAGE");
  const result=await storage(publicKey(shop,id),{method:"PUT",body:bytes,headers:{"Content-Type":"image/webp","Cache-Control":"private, no-store"}});
  if(!result.ok)throw Error("AI_STORAGE");
 }
 // SQL rechecks the full snapshot and applies once. A failed approval leaves original untouched.
 await rpc(db,"ai_bulk_apply",{shop,actor,item_id:id});
}
export async function maintainBulkQueue(db:SupabaseClient){
 // A stale running item may have consumed provider resources. It requires manual reconciliation.
 const {error:stale}=await db.from("ai_bulk_items").update({state:"uncertain"}).eq("state","running").lt("started_at",new Date(Date.now()-10*60_000).toISOString());
 if(stale)throw stale;
 const {data:old,error}=await db.from("ai_bulk_items").select("id,store_id,batch_id").eq("state","queued").lt("created_at",new Date(Date.now()-60*60_000).toISOString()).order("created_at").limit(100);
 if(error)throw error;
 for(const i of old??[]){const b=await db.from("ai_bulk_batches").select("actor_id").eq("store_id",i.store_id).eq("id",i.batch_id).single();if(b.error)throw b.error;await rpc(db,"ai_bulk_discard",{shop:i.store_id,actor:b.data.actor_id,batch:i.batch_id,item_id:i.id});}
 const {data:expired,error:readError}=await db.from("ai_bulk_items").select("id,store_id,state").is("cleaned_at",null).lt("expires_at",new Date().toISOString()).limit(100);
 if(readError)throw readError;
 const storage=mediaStore();if(!storage&&expired?.length)throw Error("AI_STORAGE");
 for(const item of expired??[]){
  // Change review state before deleting, then never delete a published copy.
  if(item.state==="review"){
   const {data:changed,error}=await db.from("ai_bulk_items").update({state:"expired"}).eq("id",item.id).eq("state","review").select("id").maybeSingle();
   if(error)throw error;if(!changed)continue;
  }
  const r=await storage!(privateKey(item.store_id,item.id),{method:"DELETE"});
  if(!r.ok&&r.status!==404)continue;
  if(item.state!=="applied"){
   const current=await db.from("ai_bulk_items").select("state").eq("id",item.id).single();
   if(current.error||current.data.state==="applied")continue;
   const orphan=await storage!(publicKey(item.store_id,item.id),{method:"DELETE"});
   if(!orphan.ok&&orphan.status!==404)continue;
  }
  const {error}=await db.from("ai_bulk_items").update({cleaned_at:new Date().toISOString()}).eq("id",item.id);if(error)throw error;
 }
 if(!bulkEnabled())return;
 const {data:queued,error:qError}=await db.from("ai_bulk_items").select("batch_id,store_id").eq("state","queued").order("created_at").limit(10);
 if(qError)throw qError;
 for(const item of queued??[]){
  const {data:batch,error}=await db.from("ai_bulk_batches").select("id,store_id,actor_id,kind,prompt,cap_each").eq("id",item.batch_id).eq("store_id",item.store_id).single();
  if(error||!batch)continue;
  const {data:allowed}=await db.rpc("ai_bulk_access",{shop:batch.store_id,actor:batch.actor_id});
  if(!allowed){await rpc(db,"ai_bulk_discard",{shop:batch.store_id,actor:batch.actor_id,batch:batch.id,item_id:null});continue;}
  try{await runBulkItem(db,batch as Batch);return;}catch{/* busy or ambiguous: do not retry provider; try another shop */}
 }
}
