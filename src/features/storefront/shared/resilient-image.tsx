import {useState,type ImgHTMLAttributes,type ReactNode} from "react";
import {usePrivatePreviewSrc} from "../../security-foundation/private-preview";
import type {Product} from "../../../lib/catalog";
type Props=Omit<ImgHTMLAttributes<HTMLImageElement>,"src"|"onError">&{sources:readonly string[];fallback:ReactNode};
export function categoryImageSources(products:readonly Product[],category:string):string[]{
 return [...new Set(products.filter(p=>p.category===category).flatMap(p=>[...p.photos,...p.variants.flatMap(v=>v.photo?[v.photo]:[])])).values()].filter(s=>typeof s==="string"&&s.trim().length>0).slice(0,8);
}
/** Try only references actually present in the same published category. No private/public authorization bypass. */
export function ResilientImage({sources,...props}:Props){
 const candidates=[...new Set(sources.filter(Boolean))];
 return <ImageAttempt key={JSON.stringify(candidates)} sources={candidates} {...props}/>;
}
function ImageAttempt({sources,fallback,...props}:Props){
 const [index,setIndex]=useState(0);
 const resolved=usePrivatePreviewSrc(sources[index]);
 if(!resolved||index>=sources.length)return <>{fallback}</>;
 return <img {...props} key={resolved} src={resolved} onError={()=>setIndex(i=>i+1)}/>;
}
