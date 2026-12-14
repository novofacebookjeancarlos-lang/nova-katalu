import {useEffect,useState,type ImgHTMLAttributes,type ReactNode} from "react";
import {usePrivatePreviewState} from "../../security-foundation/private-preview";
import type {Product} from "../../../lib/catalog";
type Props=Omit<ImgHTMLAttributes<HTMLImageElement>,"src"|"onError">&{sources:readonly string[];fallback:ReactNode};
export function categoryImageSources(products:readonly Product[],category:string,cover?:string|null):string[]{
 return [...new Set([...(cover?[cover]:[]),...products.filter(p=>p.category===category).flatMap(p=>[...p.photos,...p.variants.flatMap(v=>v.photo?[v.photo]:[])])]).values()].filter(s=>typeof s==="string"&&s.trim().length>0).slice(0,8);
}
/** Try only references actually present in the same published category. No private/public authorization bypass. */
export function ResilientImage({sources,...props}:Props){
 const candidates=[...new Set(sources.filter(Boolean))];
 return <ImageAttempt key={JSON.stringify(candidates)} sources={candidates} {...props}/>;
}
function ImageAttempt({sources,fallback,...props}:Props){
 const [index,setIndex]=useState(0);
 const resolved=usePrivatePreviewState(sources[index],props.loading==="lazy");
 useEffect(()=>{if(resolved.state==="failed"&&index<sources.length)setIndex(i=>i+1);},[resolved.state,index,sources.length]);
 if(!resolved.url||index>=sources.length)return <>{fallback}{resolved.anchor&&<span hidden ref={resolved.anchor}/>}</>;
 return <img decoding="async" {...props} key={resolved.url} src={resolved.url} onError={()=>setIndex(i=>i+1)}/>;
}
