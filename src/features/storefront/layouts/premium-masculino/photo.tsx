import {Package} from "lucide-react";
import {imageCandidates,useResilientImageAttempt} from "../../shared/media-state";
function ImageAttempt({sources,alt,eager}:{sources:string[];alt:string;eager?:boolean}){
 const {resolved,exhausted,fail}=useResilientImageAttempt(sources,!eager);
 return resolved.url&&!exhausted?<img src={resolved.url} alt={alt} loading={eager?"eager":"lazy"} decoding="async" onError={fail} draggable={false}/>:<><Package aria-hidden="true"/>{resolved.anchor&&<span hidden ref={resolved.anchor}/>}</>;
}
export function ProductImage({sources=[],src,alt="",eager}:{sources?:readonly string[];src?:string;alt?:string;eager?:boolean}){
 const candidates=imageCandidates([...(src?[src]:[]),...sources]);
 return <span className="pm-photo"><ImageAttempt key={JSON.stringify(candidates)} sources={candidates} alt={alt} eager={eager}/></span>;
}
