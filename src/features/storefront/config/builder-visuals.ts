import type { LayoutId } from "./defaults";
import { typePair } from "./identity";
import { safeVisualProperties, textBlockId, type CatalogBuilder, type VisualProperties } from "./builder";
type Targets={root:string[];text?:string[];grid?:string[];rail?:string[];hide?:boolean};
/** Each renderer owns its own target map. The common compiler only emits bounded visual properties. */
const footer:Targets={root:[".store-footer-v2"],text:[".store-footer-column h2",".store-footer-column a",".store-footer-column span",".store-footer-column button",".store-footer-bottom"],grid:[".store-footer-grid"]};
const classic:Record<string,Targets>={
 page:{root:[".classico-store"]},announcement:{root:[".virtual-notice"],hide:true},
 header:{root:[".virtual-header"],text:[".virtual-brand",".virtual-bag"]},
 search:{root:[".virtual-search"],text:[".virtual-search input"],hide:true},
 banner:{root:[".virtual-hero"]},categories:{root:[".virtual-departments"],text:[".virtual-departments h2"],grid:[".virtual-departments ul"]},
 categoryCard:{root:[".virtual-departments li button"],text:[".virtual-departments li button > span:last-child"]},
 products:{root:[".atelier-main"],text:[".virtual-product-heading",".atelier-section-title h2"],grid:[".catalog-product-grid"]},
 productCard:{root:[".virtual-product"],text:[".virtual-product-name",".virtual-pricing strong"]},
 buyButton:{root:[".virtual-product-cta .classic-buy",".virtual-product-cta button:not(:disabled)",".classic-detail-buy:not(:disabled)"]},
 productDetail:{root:[".classic-detail"],text:[".classic-purchase h1",".classic-prices strong"]},
 footer
};
const collections:Record<string,Targets>={
 page:{root:[".seg-store"]},announcement:{root:[".seg-announcement"],hide:true},
 header:{root:[".seg-header"],text:[".seg-logo",".seg-header-actions a",".seg-header-actions button"]},
 search:{root:[".seg-search"],text:[".seg-search input"],hide:true},
 navigation:{root:[".seg-nav"],text:[".seg-nav button"]},
 banner:{root:[".seg-banner"],text:[".seg-banner-fallback h2"]},
 categories:{root:[".fashion-collections"],text:[".fashion-collections-heading h2"],grid:[".fashion-collections-rail"]},
 categoryCard:{root:[".fashion-collection-image"],text:[".fashion-collection-name"]},
 products:{root:[".seg-listing"],text:[".seg-list-head h2"],grid:[".seg-grid"]},
 productCard:{root:[".seg-card"],text:[".seg-card h3",".seg-prices strong",".seg-title-button"]},
 buyButton:{root:[".seg-card-actions .seg-buy:not(:disabled)",".seg-purchase .seg-buy:not(:disabled)"]},
 productDetail:{root:[".fashion-detail"],text:[".seg-purchase h1",".seg-purchase .seg-prices strong"]},
 footer
};
const v2:Record<string,Targets>={
 page:{root:[".v2-shell"]},announcement:{root:[".v2-offer-announcement"],hide:true},
 benefits:{root:[".v2-trust-strip"],text:[".v2-trust-item"],hide:true},
 header:{root:[".v2-header",".v2-product-header"],text:[".v2-logo",".v2-product-brand",".v2-header nav button",".v2-bag"]},
 search:{root:[".v2-header-search",".v2-search",".v2-mobile-search-toggle"],text:[".v2-header-search input",".v2-search input"],hide:true},
 navigation:{root:[".v2-header nav"],text:[".v2-header nav button"]},
 banner:{root:['[data-builder-block="banner"]']},
 middleBanner:{root:['[data-builder-block="middleBanner"]']},
 bottomBanner:{root:['[data-builder-block="bottomBanner"]']},
 categories:{root:[".v2-collections"],text:[".v2-collections h2"],grid:[".v2-icons"]},
 categoryCard:{root:[".v2-icons button"],text:[".v2-icons button"]},
 collectionTiles:{root:[".v2-tiles button"],text:[".v2-tiles button > span"]},
 products:{root:['[data-builder-block="products"] .v2-section',".v2-list"],text:['[data-builder-block="products"] .v2-title h2',".v2-list h2"],grid:['[data-builder-block="products"] .v2-rail',".v2-list > div"],rail:['[data-builder-block="products"] .v2-rail .v2-card',".v2-list > div .v2-card"]},
 categoryRows:{root:['[data-builder-block="categoryRows"] .v2-section'],text:['[data-builder-block="categoryRows"] .v2-title h2'],grid:['[data-builder-block="categoryRows"] .v2-rail'],rail:['[data-builder-block="categoryRows"] .v2-rail .v2-card']},
 productCard:{root:[".v2-home .v2-card"],text:[".v2-name",".v2-card strong"]},
 buyButton:{root:[".v2-product-buy:not(:disabled)"]},
 productDetail:{root:[".v2-product-layout"],text:[".v2-product-title",".v2-product-current"]},
 shipping:{root:[".v2-delivery"],text:[".v2-delivery h2",".v2-delivery p"]},
 faq:{root:[".v2-faq"],text:[".v2-faq h2",".v2-faq summary",".v2-faq details p"]},
 footer
};
const beauty:Record<string,Targets>={page:{root:[".beauty-store"]},header:{root:[".beauty-header"]},search:{root:[".beauty-search"],hide:true},banner:{root:[".beauty-cosmetic-hero",".beauty-perfume-hero"]},categories:{root:[".beauty-categories"]},products:{root:[".beauty-collection"],grid:[".beauty-grid"]},productCard:{root:[".beauty-card"]},buyButton:{root:[".beauty-cta",".classic-detail-buy"]},productDetail:{root:[".beauty-detail"]},footer};
const targets:Record<LayoutId,Record<string,Targets>>={"premium-cosmeticos":beauty,"premium-perfumaria":beauty,classico:classic,colecoes:collections,vitrine2:v2,"premium-showroom":{page:{root:[".sr-stage"]},header:{root:[".sr-stage > header"]},search:{root:[".sr-menu-controls input"],hide:true},categories:{root:[".sr-menu-controls select"]},products:{root:[".sr-stage main"]},buyButton:{root:[".sr-buy-action"]},productDetail:{root:[".sr-buy"]}},"premium-masculino":{page:{root:[".pm-store"]},header:{root:[".pm-header"]},search:{root:[".pm-search"],hide:true},categories:{root:[".pm-categories"]},products:{root:[".pm-products"],grid:[".pm-grid"]},productCard:{root:[".pm-card"]},buyButton:{root:[".pm-buy"]},productDetail:{root:[".pm-detail"]},footer}};
export function visualTargets(layout:LayoutId,area:string):Targets|undefined{
 if(textBlockId.test(area))return {root:['[data-builder-block="'+area+'"]'],text:['[data-builder-block="'+area+'"] h2','[data-builder-block="'+area+'"] p']};
 return Object.prototype.hasOwnProperty.call(targets[layout],area)?targets[layout][area]:undefined;
}
export function visualAreas(layout:LayoutId){return Object.keys(targets[layout]);}
export function visualControls(layout:LayoutId,area:string){
 const t=visualTargets(layout,area);
 return {gap:!!t?.grid,columns:area==="products"||area==="categoryRows",hidden:!!t?.hide};
}
function rule(prefix:string,selectors:string[]|undefined,properties:string[]){
 if(!selectors?.length||!properties.length)return "";
 return selectors.map(selector=>prefix+" "+selector).join(",")+"{"+properties.join(";")+"}";
}
function emit(prefix:string,t:Targets,style:VisualProperties,allowColumns:boolean){
 const base:string[]=[],copy:string[]=[],grid:string[]=[];
 if(style.background){base.push("background-color:"+style.background);base.push("background-image:none");}
 if(style.color){base.push("color:"+style.color);copy.push("color:"+style.color);}
 if(style.padding!==undefined)base.push("padding-block:"+style.padding+"px");
 if(style.radius!==undefined)base.push("border-radius:"+style.radius+"px");
 if(style.fontSize!==undefined){base.push("font-size:"+style.fontSize+"px");copy.push("font-size:"+style.fontSize+"px");}
 if(style.font){const font=typePair(style.font);base.push('font-family:"'+font.body+'",sans-serif');copy.push('font-family:"'+font.heading+'",sans-serif');}
 if(style.alignment){base.push("text-align:"+style.alignment);copy.push("text-align:"+style.alignment);}
 if(t.hide&&style.hidden===true)base.push("display:none");
 if(style.gap!==undefined)grid.push("gap:"+style.gap+"px");
 if(allowColumns&&style.columns!==undefined&&!t.rail)grid.push("grid-template-columns:repeat("+style.columns+",minmax(0,1fr))");
 const rail=allowColumns&&style.columns!==undefined?["flex-basis:calc("+100/style.columns+"% - "+(style.gap??12)+"px)"]:[];
 return rule(prefix,t.root,base)+rule(prefix,t.text,copy)+rule(prefix,t.grid,grid)+rule(prefix,t.rail,rail);
}
/** Only constant selectors, bounded integers and validated colors/font IDs enter CSS. */
export function catalogBuilderCSS(builder:CatalogBuilder|undefined,layout:LayoutId,instance:string):string{
 if(!builder?.styles||!/^[a-zA-Z0-9_-]+$/.test(instance))return "";
 // Specific to this rendered catalog, with precedence over the theme's base selectors.
 const prefix='[data-builder-instance="'+instance+'"][data-builder-instance][data-builder-instance]';
 let desktop="",mobile="",desktopVisibility="",mobileVisibility="";
 for(const [area,devices] of Object.entries(builder.styles)){
   const target=visualTargets(layout,area);if(!target||!devices||typeof devices!=="object")continue;
   const controls=visualControls(layout,area);
   const d=safeVisualProperties(devices.desktop),m=safeVisualProperties(devices.mobile);
   desktop+=emit(prefix,target,{...d,hidden:undefined},controls.columns);
   mobile+=emit(prefix,target,{...m,hidden:undefined},controls.columns);
   if(target.hide&&d.hidden===true)desktopVisibility+=rule(prefix,target.root,["display:none"]);
   if(target.hide&&(m.hidden??d.hidden)===true)mobileVisibility+=rule(prefix,target.root,["display:none"]);
 }
 return desktop+(desktopVisibility?"@container "+instance+" (min-width:641px){"+desktopVisibility+"}":"")+(mobile||mobileVisibility?"@container "+instance+" (max-width:640px){"+mobile+mobileVisibility+"}":"");
}

/** Select the nearest real element in preview, not a parallel screenshot/mockup. */
export function findVisualArea(layout:LayoutId,element:Element,boundary:Element):string|undefined{
 let best:string|undefined,depth=Infinity;
 for(const [area,t] of Object.entries(targets[layout])){
  for(const selector of t.root){
    const match=element.closest(selector);if(!match||!boundary.contains(match))continue;
    let distance=0;for(let node:Element|null=element;node&&node!==match;node=node.parentElement)distance++;
    if(distance<=depth){best=area;depth=distance;}
  }
 }
 const text=element.closest("[data-builder-block]");
 const id=text?.getAttribute("data-builder-block")??"";
 if(text&&boundary.contains(text)&&textBlockId.test(id))return id;
 return best;
}
