import { usePrivatePreviewSrc } from "../../features/security-foundation/private-preview";
import { useState, type ReactNode } from "react";
import { Package, Tags } from "lucide-react";
import "./product-thumbnail.css";
type EntityKind="product"|"category";
type ImageProps={src?:string|null;alt?:string;eager?:boolean;fallbackSize?:number;kind?:EntityKind};
/** Authenticated private photos only render after the existing preview hook has resolved.
 * Missing, unreadable and failed images display a stable non-distorting fallback. */
export function ProductPhotoContent({src,alt="",eager,fallbackSize=18,kind="product"}:ImageProps){
 const resolved=usePrivatePreviewSrc(src);
 const [failed,setFailed]=useState<string>();
 const Icon=kind==="category"?Tags:Package;
 return resolved&&failed!==resolved
  ?<img src={resolved} alt={alt} loading={eager?"eager":"lazy"} decoding="async" onError={()=>setFailed(resolved)}/>
  :<Icon size={fallbackSize} aria-hidden="true"/>;
}
export function ProductThumbnail({src,alt="",size=40,kind="product"}:ImageProps&{size?:number}){
 return <span className="product-thumbnail" data-kind={kind} style={{width:size,height:size}}><ProductPhotoContent src={src} alt={alt} kind={kind}/></span>;
}
export function ProductThumbnailLabel({src,children,size,kind="product"}:{src?:string|null;children:ReactNode;size?:number;kind?:EntityKind}){
 return <span className="product-thumbnail-label"><ProductThumbnail src={src} size={size} kind={kind}/><span className="product-thumbnail-text">{children}</span></span>;
}
