import { ResilientImage } from "../../features/storefront/shared/resilient-image";
import type { ReactNode } from "react";
import { Package, Tags } from "lucide-react";
import "./product-thumbnail.css";
type EntityKind="product"|"category";
type ImageProps={src?:string|null;sources?:readonly string[];alt?:string;eager?:boolean;fallbackSize?:number;kind?:EntityKind};
/** Authenticated private photos only render after the existing preview hook has resolved.
 * Missing, unreadable and failed images display a stable non-distorting fallback. */
export function ProductPhotoContent({src,sources,alt="",eager,fallbackSize=18,kind="product"}:ImageProps){
 const Icon=kind==="category"?Tags:Package;
 const candidates=[...(src?[src]:[]),...(sources??[])];
 return <ResilientImage sources={candidates} alt={alt} loading={eager?"eager":"lazy"} decoding="async" fallback={<Icon size={fallbackSize} aria-hidden="true"/>}/>;
}
export function ProductThumbnail({src,sources,alt="",size=40,kind="product"}:ImageProps&{size?:number}){
 return <span className="product-thumbnail" data-kind={kind} style={{width:size,height:size}}><ProductPhotoContent src={src} sources={sources} alt={alt} kind={kind}/></span>;
}
/** A named entity already has a visible label. Its thumbnail is decorative, never a repeated accessible name. */
export function ProductThumbnailLabel({src,sources,children,size,kind="product",className="product-thumbnail-label",textClassName="product-thumbnail-text"}:{src?:string|null;sources?:readonly string[];children:ReactNode;size?:number;kind?:EntityKind;className?:string;textClassName?:string}){
 return <span className={className}><ProductThumbnail src={src} sources={sources} alt="" size={size} kind={kind}/><span className={textClassName||undefined}>{children}</span></span>;
}
