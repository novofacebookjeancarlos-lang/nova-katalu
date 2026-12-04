import type { SupabaseClient } from "@supabase/supabase-js";

export type MediaReference={shop:string;key:string;area:"product"|"logo"};
const uuid="[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const keyPattern=new RegExp(`^vitrina-media/(${uuid})/(product|logo)/${uuid}\\.(?:jpg|png|webp|avif)$`,"i");
export function parseMediaReference(key:string):MediaReference|null {
 const match=keyPattern.exec(key);
 if(!match)return null;
 return {shop:match[1]!.toLowerCase(),key,area:match[2]!.toLowerCase() as MediaReference["area"]};
}
export function legacyMediaKey(value:string):string|null{
 try{
  const url=new URL(value);
  if(url.protocol!=="https:"||url.hostname!=="img.kataluu.com.br"||url.port||url.username||url.password||url.search||url.hash)return null;
  const key=decodeURIComponent(url.pathname.slice(1));
  return parseMediaReference(key)?key:null;
 }catch{return null;}
}
function matchesUrl(value:unknown,key:string):boolean {
 if(typeof value!=="string")return false;
 if(legacyMediaKey(value)===key)return true;
 try {const url=new URL(value,"https://media.invalid");
 return url.pathname==="/api/media"&&url.searchParams.getAll("key").length===1&&url.searchParams.get("key")===key;
 }catch{return false;}
}
export function containsMedia(value:unknown,key:string):boolean {
 if(matchesUrl(value,key))return true;
 if(Array.isArray(value))return value.some(item=>containsMedia(item,key));
 if(value&&typeof value==="object")return Object.values(value).some(item=>containsMedia(item,key));
 return false;
}
export function catalogReferencesMedia(catalog:unknown,reference:MediaReference):boolean{
 if(!catalog||typeof catalog!=="object")return false;
 const row=catalog as {id?:unknown;theme?:unknown;products?:unknown};
 return row.id===reference.shop&&(containsMedia(row.theme,reference.key)||containsMedia(row.products,reference.key));
}
export async function canReadMedia(reference:MediaReference,anonymous:SupabaseClient|null,owner:SupabaseClient|null,token:string|undefined,lookupStore:(id:string)=>Promise<{slug:string;suspended_at:string|null;published?:unknown}|null>,publishedReference?:(reference:MediaReference,store:{slug:string;suspended_at:string|null;published?:unknown})=>Promise<boolean|null>):Promise<boolean>{
 // Private previews require a verified bearer and ownership, not merely a guessed key.
 if(owner&&token){
  const {data:{user},error}=await owner.auth.getUser(token);
  if(!error&&user){const check=await owner.rpc("owns_store",{store:reference.shop});if(!check.error&&check.data===true){const store=await lookupStore(reference.shop);if(store&&store.suspended_at===null)return true;}}
 }
 if(!anonymous)return false;
 const store=await lookupStore(reference.shop);
 if(!store||store.suspended_at!==null)return false;
 if(publishedReference){const matched=await publishedReference(reference,store);if(matched!==null)return matched;}
 const {data,error}=await anonymous.rpc("public_catalog",{shop_slug:store.slug});
 return !error&&catalogReferencesMedia(data,reference);
}
