import {parseMediaReference,legacyMediaKey} from "./media-read-policy.ts";
export function publicMediaPath(src:string):string{
 const key=legacyMediaKey(src);
 return key?"/api/media?"+new URLSearchParams({key}).toString():src;
}
export function privatePreviewPath(src:string,shop:string):string|null{
 try{
  const url=new URL(publicMediaPath(src),"https://preview.invalid");
  if(url.pathname!=="/api/media"||url.searchParams.getAll("key").length!==1)return null;
  const key=url.searchParams.get("key")??"",ref=parseMediaReference(key);
  if(!ref||ref.shop!==shop.toLowerCase())return null;
  return "/api/media?"+new URLSearchParams({key}).toString();
 }catch{return null;}
}
