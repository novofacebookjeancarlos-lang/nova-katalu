/** Legacy visual selection transport only. No price table, no tier authorization.
 * The only quote is commercial_quote_bundle in SQL. */
export type PlanType="catalogo"|"loja";
export type PlanSelection={tipo:PlanType;faixaProdutos:number;faixaFotos:number;
 videoHospedagem?:number;videoViews?:number};
export const defaultSelection:PlanSelection={tipo:"catalogo",faixaProdutos:100,faixaFotos:5};
export const previewStorageKey="kataluu.retired-plan-preview";
export function selectionForMode(tipo:PlanType):PlanSelection{return {...defaultSelection,tipo};}
export function encodeSelection(v:PlanSelection):string{
 if(v.tipo!=="catalogo"&&v.tipo!=="loja")throw Error("COMMERCIAL_SELECTION_INVALID");
 return v.tipo==="catalogo"?"catalog":"storefront";
}
export function decodeSelection(raw:unknown):PlanSelection|undefined{
 if(raw==="catalog"||raw==="catalogo")return selectionForMode("catalogo");
 if(raw==="storefront"||raw==="loja")return selectionForMode("loja");
 return undefined;
}
export function previewHref(path:string,selection:PlanSelection):string{
 const url=new URL(path,"https://kataluu.invalid");
 url.searchParams.set("plano",encodeSelection(selection));
 return url.pathname+url.search+url.hash;
}
export function nextSelection(_current:PlanSelection,_kind:"products"|"photos"):undefined{
 // Only SQL-published expansion prices can form an upgrade.
 return undefined;
}
export function restorePreview(_raw:string|null,_now:number):undefined{return undefined;}
export function storePreview(_selection:PlanSelection,_now:number):string{
 throw Error("COMMERCIAL_LEGACY_PREVIEW_RETIRED");
}
