import {ResilientImage} from "../features/storefront/shared/resilient-image";
import {Package,Tags} from "lucide-react";
export type EntityKind="product"|"category";
export type ImageProps={src?:string|null;sources?:readonly string[];alt?:string;eager?:boolean;fallbackSize?:number;kind?:EntityKind};
/** Authenticated private photos only render after the existing preview hook has resolved.
 * Missing, unreadable and failed images display a stable non-distorting fallback. */
export function ProductPhotoContent({src,sources,alt="",eager,fallbackSize=18,kind="product"}:ImageProps){
 const Icon=kind==="category"?Tags:Package;
 const candidates=[...(src?[src]:[]),...(sources??[])];
 return <ResilientImage sources={candidates} alt={alt} loading={eager?"eager":"lazy"} decoding="async" fallback={<Icon size={fallbackSize} aria-hidden="true"/>}/>;
}
