/**
 * Cleanup is permitted only for an upload key generated for THIS unacknowledged
 * request. Do not use this method for published, referenced, or retained media.
 * An ambiguous R2 PUT may have succeeded: the unique key was never returned,
 * so no catalogue reference can point to it.
 */
export async function discardUnpublishedUpload(
 object:(key:string,init?:RequestInit)=>Promise<Response>,key:string,
):Promise<boolean> {
 if(!/^vitrina-media\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/(?:product|logo)\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:jpg|png|webp|avif)$/i.test(key))
   return false;
 try {
  const result=await object(key,{method:"DELETE",signal:AbortSignal.timeout(8000)});
  return result.ok||result.status===404;
 }catch{return false;}
}
