import type { ReactNode } from "react";
import "./product-thumbnail.css";
import {ProductPhotoContent,type EntityKind,type ImageProps} from "../../components/product-photo-content";
export {ProductPhotoContent} from "../../components/product-photo-content";
export function ProductThumbnail({src,sources,alt="",size=40,kind="product"}:ImageProps&{size?:number}){
 return <span className="product-thumbnail" data-kind={kind} style={{width:size,height:size}}><ProductPhotoContent src={src} sources={sources} alt={alt} kind={kind}/></span>;
}
/** A named entity already has a visible label. Its thumbnail is decorative, never a repeated accessible name. */
export function ProductThumbnailLabel({src,sources,children,size,kind="product",className="product-thumbnail-label",textClassName="product-thumbnail-text"}:{src?:string|null;sources?:readonly string[];children:ReactNode;size?:number;kind?:EntityKind;className?:string;textClassName?:string}){
 return <span className={className}><ProductThumbnail src={src} sources={sources} alt="" size={size} kind={kind}/><span className={textClassName||undefined}>{children}</span></span>;
}
