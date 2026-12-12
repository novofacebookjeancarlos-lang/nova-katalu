import type {PlanSelection} from "./selection.ts";
export type PlanUsage={products:number;photos:number};
export function planUsageIssue(usage:PlanUsage,selection:PlanSelection):"PLAN_PRODUCTS_LIMIT"|"PLAN_PHOTOS_LIMIT"|null{
 if(usage.products>selection.faixaProdutos)return "PLAN_PRODUCTS_LIMIT";
 if(usage.photos>selection.faixaFotos)return "PLAN_PHOTOS_LIMIT";
 return null;
}
/** No local tier escalation: SQL Control is the authority for expansion limits. */
export function minimumForUsage(selection:PlanSelection,usage?:PlanUsage|null):PlanSelection|null{
 return usage&&planUsageIssue(usage,selection)!==null?null:selection;
}
