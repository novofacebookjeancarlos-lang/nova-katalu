import {type ImgHTMLAttributes,type ReactNode} from "react";
import {imageCandidates,useResilientImageAttempt,usePreviewImageState} from "../../shared/media-state";
import { Package } from "lucide-react";
import "./media.css";
type Props=Omit<ImgHTMLAttributes<HTMLImageElement>,"src"|"onError">&{sources:readonly string[];fallback:ReactNode};
export function ResilientImage({sources,...props}:Props){
 const candidates=imageCandidates(sources);
 return <ImageAttempt key={JSON.stringify(candidates)} sources={candidates} {...props}/>;
}
function ImageAttempt({sources,fallback,...props}:Props){
 const {resolved,exhausted,fail}=useResilientImageAttempt(sources,props.loading==="lazy");
 if(!resolved.url||exhausted)return <>{fallback}{resolved.anchor&&<span hidden ref={resolved.anchor}/>}</>;
 return <img decoding="async" {...props} key={resolved.url} src={resolved.url} onError={fail}/>;
}
export function PreviewImage({src,alt="",onError,loading,...props}:ImgHTMLAttributes<HTMLImageElement>){
 const {display,unavailable,fail}=usePreviewImageState(src,loading);
 if(unavailable)return alt?<span role="img" aria-label={alt}>{alt}</span>:null;
 if(!display.url)return display.anchor?<span hidden ref={display.anchor}/>:null;
 return <img decoding="async" {...props} loading={loading} alt={alt} src={display.url} onError={event=>{fail();onError?.(event);}}/>;
}
type PhotoProps={src?:string|null;sources?:readonly string[];alt?:string;eager?:boolean;fallbackSize?:number};
function PhotoContent({src,sources,alt="",eager,fallbackSize=18}:PhotoProps){
 return <ResilientImage sources={[...(src?[src]:[]),...(sources??[])]} alt={alt} loading={eager?"eager":"lazy"} decoding="async" fallback={<Package size={fallbackSize} aria-hidden="true"/>}/>;
}
export function ProductImage({children,className,fallbackSize=40,...photo}:PhotoProps&{children?:ReactNode;className?:string}){
 return <span data-layout-media="colecoes" className={["product-media",className].filter(Boolean).join(" ")}><PhotoContent {...photo} fallbackSize={fallbackSize}/>{children}</span>;
}
export function ProductThumbnail({size=40,...photo}:PhotoProps&{size?:number}){
 return <span data-layout-thumbnail="colecoes" style={{width:size,height:size}}><PhotoContent {...photo}/></span>;
}
