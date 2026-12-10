import type {ReactNode} from "react";
import {ProductPhotoContent} from "../../../ui/vitrina/product-thumbnail";

export type AddProduct = (id:string, quantity?:number)=>void;

/** The same product media surface in every live storefront and cart. */
export function ProductImage({src,sources,alt="",eager,children,className,fallbackSize=40}:{
 src?:string|null;sources?:readonly string[];alt?:string;eager?:boolean;children?:ReactNode;className?:string;fallbackSize?:number;
}){
 return <span className={["product-media",className].filter(Boolean).join(" ")}><ProductPhotoContent src={src} sources={sources} alt={alt} eager={eager} fallbackSize={fallbackSize}/>{children}</span>;
}
