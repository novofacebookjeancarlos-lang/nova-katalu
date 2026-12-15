import type {ReactNode} from "react";
import {Package} from "lucide-react";
import {ResilientImage} from "./resilient-image";
export type {AddProduct} from "./contracts";
/** Transitional bag-only media view; storefront renderers own their media. */
export function ProductImage({src,sources,alt="",eager,children,className,fallbackSize=40}:{
 src?:string|null;sources?:readonly string[];alt?:string;eager?:boolean;children?:ReactNode;className?:string;fallbackSize?:number;
}){
 return <span data-bag-product-media className={["product-media",className].filter(Boolean).join(" ")}><ResilientImage sources={[...(src?[src]:[]),...(sources??[])]} alt={alt} loading={eager?"eager":"lazy"} decoding="async" fallback={<Package size={fallbackSize} aria-hidden="true"/>}/>{children}</span>;
}
