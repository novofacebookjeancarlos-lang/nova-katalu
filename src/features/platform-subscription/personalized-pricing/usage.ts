import {pricingConfig} from "./pricing.config.ts";
import type {PlanSelection} from "./calculate-plan.ts";
export type PlanUsage={products:number;photos:number};
export function planUsageIssue(usage:PlanUsage,selection:PlanSelection):"PLAN_PRODUCTS_LIMIT"|"PLAN_PHOTOS_LIMIT"|null{
 if(usage.products>selection.faixaProdutos)return "PLAN_PRODUCTS_LIMIT";
 if(usage.photos>selection.faixaFotos)return "PLAN_PHOTOS_LIMIT";
 return null;
}
export function minimumForUsage(selection:PlanSelection,usage?:PlanUsage|null):PlanSelection|null{
 const c=pricingConfig[selection.tipo];
 const products=c.products.find(t=>t.limit>=Math.max(selection.faixaProdutos,usage?.products??0));
 const photos=c.photos.find(t=>t.limit>=Math.max(selection.faixaFotos,usage?.photos??0));
 return products&&photos?{...selection,faixaProdutos:products.limit,faixaFotos:photos.limit}:null;
}
