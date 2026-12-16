import {Camera,Globe2,Layers3,PackagePlus,Puzzle,Sparkles,ShoppingBag,Workflow,Music2} from "lucide-react";
import type {CommercialOffer} from "../commercial-ui/contracts";

/** Visual identity only: commercial rights, prices and availability stay server-owned. */
export function ResourceIcon({code,kind,foundation=false}:{code:string;kind:CommercialOffer["kind"];foundation?:boolean}){
 const name=code.toLowerCase();
 if(name.includes("bling"))return <span className={foundation?"pt-account-icon":"commercial-resource-visual"}><img src="/upgrade-brands/bling.svg" alt="" loading="lazy"/></span>;
 if(name.includes("google")||name.includes("shopping"))return <span className={foundation?"pt-account-icon":"commercial-resource-visual"}><img src="/upgrade-brands/google.svg" alt="" loading="lazy"/></span>;
 if(name.includes("tiktok"))return <span className={foundation?"pt-account-icon":"commercial-resource-visual"}><img src="/storefront-brands/tiktok.svg" alt="" loading="lazy"/></span>;
 const Icon=name.includes("domain")?Globe2:name.includes("photo")?Camera:name.includes("product")?PackagePlus:name.includes("ai")?Sparkles:name.includes("erp")?Workflow:name.includes("social")?Music2:kind==="expansion"?Layers3:kind==="consumption"?Sparkles:kind==="addon"?Puzzle:ShoppingBag;
 return <span className={foundation?"pt-account-icon":"commercial-resource-visual"}><Icon size={23} strokeWidth={1.9} aria-hidden="true"/></span>;
}
