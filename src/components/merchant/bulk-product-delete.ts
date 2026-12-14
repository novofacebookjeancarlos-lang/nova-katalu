import type {SupabaseClient} from "@supabase/supabase-js";

export type BulkDeleteResult={deleted:string[];blocked:string[];missing:string[];cleanupPending:boolean};
const idsArray=(value:unknown):value is string[]=>Array.isArray(value)&&value.every(x=>typeof x==="string");
export async function runProductDeletion(
 ids:readonly string[],send:(ids:string[])=>Promise<unknown>,progress:(done:number)=>void=()=>{},
){
 const selected=[...new Set(ids)],result:BulkDeleteResult={deleted:[],blocked:[],missing:[],cleanupPending:false};
 let confirmed=0;
 for(let offset=0;offset<selected.length;offset+=50){
  const batch=selected.slice(offset,offset+50);
  try{
   const data=await send(batch) as Partial<BulkDeleteResult>|null;
   if(!data||!idsArray(data.deleted)||!idsArray(data.blocked)||!idsArray(data.missing)||typeof data.cleanupPending!=="boolean")
    throw Error("Resposta inválida");
   const received=[...data.deleted,...data.blocked,...data.missing];
   if(received.length!==batch.length||new Set(received).size!==batch.length||received.some(id=>!batch.includes(id)))
    throw Error("Resposta incompleta");
   result.deleted.push(...data.deleted);result.blocked.push(...data.blocked);result.missing.push(...data.missing);
   result.cleanupPending=result.cleanupPending||data.cleanupPending;
   confirmed+=batch.length;progress(confirmed);
  }catch{
   // An interrupted response may already have committed. Never claim that
   // the unconfirmed batch was deleted or resend without user confirmation.
   return {...result,unconfirmed:selected.length-confirmed};
  }
 }
 return {...result,unconfirmed:0};
}
export function deleteSelectedProducts(db:SupabaseClient,shop:string,ids:readonly string[],progress:(done:number)=>void){
 return runProductDeletion(ids,async batch=>{
  const {data}=await db.auth.getSession();
  if(!data.session)throw Error("Sessão expirada");
  const response=await fetch("/api/media?delete_products=1",{
   method:"POST",headers:{Authorization:"Bearer "+data.session.access_token,"X-Shop":shop,"Content-Type":"application/json"},
   body:JSON.stringify({ids:batch}),cache:"no-store",
  });
  if(!response.ok)throw Error("Não foi possível confirmar a exclusão");
  return response.json();
 },progress);
}
