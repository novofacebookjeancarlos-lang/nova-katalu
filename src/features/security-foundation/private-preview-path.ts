import {parseMediaReference,legacyMediaKey} from "./media-read-policy.ts";
export function publicMediaPath(src:string):string{
 const key=legacyMediaKey(src);
 if(key)return "/api/media?"+new URLSearchParams({key}).toString();
 try{
  const url=new URL(src,"https://media.invalid");
  const managed=url.origin==="https://media.invalid"||url.hostname==="kataluu.com.br"||url.hostname.endsWith(".kataluu.com.br");
  const candidate=url.searchParams.get("key")??"";
  if(managed&&url.pathname==="/api/media"&&url.searchParams.getAll("key").length===1&&parseMediaReference(candidate))return "/api/media?"+new URLSearchParams({key:candidate}).toString();
 }catch{}
 return src;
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
