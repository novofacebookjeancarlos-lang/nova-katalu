import {parseImportTempKey} from "./media-temp-keys.ts";

/**
 * A staged object is disposable only AFTER the definitive R2 copy has been
 * verified and its promotion transaction committed. Never delete a catalog
 * image or a temp key belonging to another shop.
 *
 * A failed DELETE or bookkeeping update leaves the upload eligible for the
 * independent, lease-fenced scheduled garbage collector.
 */
export async function evictPromotedImportTemp(
  temp:(key:string,init?:RequestInit)=>Promise<Response>,
  shop:string,
  key:string,
  confirmRemoved:()=>Promise<boolean>,
):Promise<boolean>{
  const parsed=parseImportTempKey(key);
  if(!parsed||parsed.shop!==shop.toLowerCase())return false;
  try{
    const deleted=await temp(key,{method:"DELETE",signal:AbortSignal.timeout(8000)});
    if(!deleted.ok&&deleted.status!==404)return false;
    return await confirmRemoved();
  }catch{return false;}
}
