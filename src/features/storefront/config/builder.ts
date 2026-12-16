import type { Theme } from "../../../lib/catalog";
import type { LayoutId } from "./defaults";
import type { SectionId } from "./layout-settings";
import { layoutSettings } from "./layout-settings";
import { typePairs } from "./identity";

export const coreKinds = ["banner","categories","products"] as const;
export const extraKinds = ["middleBanner","bottomBanner","categoryRows","shipping","faq"] as const;
export type HomeKind = SectionId | typeof extraKinds[number] | "text";
export type HomeBlock = {id:string;kind:HomeKind;title?:string;text?:string};
export type BuilderDevice = "desktop"|"mobile";
export type VisualProperties = {
  background?:string;color?:string;padding?:number;radius?:number;gap?:number;
  fontSize?:number;font?:string;alignment?:"left"|"center"|"right";columns?:number;hidden?:boolean;
};
export type BuilderAppearance = Pick<Theme,"font"|"radius"|"buttonStyle">;
export type CatalogBuilder = {
  appearance?:BuilderAppearance;
  home?:HomeBlock[];
  styles?:Record<string,Partial<Record<BuilderDevice,VisualProperties>>>;
};
export const blockNames:Record<HomeKind,string> = {
  banner:"Banner principal",categories:"Categorias",products:"Produtos em destaque",
  middleBanner:"Banner intermediário",bottomBanner:"Banner final",categoryRows:"Prateleiras por categoria",
  shipping:"Informações de entrega",faq:"Perguntas frequentes",text:"Texto personalizado"
};
export const maxHomeBlocks=24;
export const textBlockId=/^text-[0-9a-f-]{36}$/;
export const colorPattern=/^#[a-f0-9]{6}$/i;
export const visualAreaNames:Record<string,string>={
 page:"Fundo da loja",announcement:"Mensagem no topo",header:"Topo da loja",search:"Campo de busca",
 navigation:"Menu da loja",banner:"Banner principal",categories:"Lista de categorias",
 categoryCard:"Foto da categoria",products:"Lista de produtos",productCard:"Cartão do produto",
 buyButton:"Botão de comprar",productDetail:"Detalhes do produto",footer:"Rodapé da loja",
 benefits:"Informações e benefícios",middleBanner:"Banner do meio",bottomBanner:"Banner do fim",
 categoryRows:"Produtos por categoria",shipping:"Informações de entrega",faq:"Perguntas frequentes",
 collectionTiles:"Fotos das coleções"
};
export function availableHomeKinds(id:LayoutId):HomeKind[]{
 return id==="vitrine2"?[...coreKinds,...extraKinds,"text"]:[...coreKinds,"text"];
}
export function activeBuilder(theme:Theme,mode?:string):CatalogBuilder|undefined{
 if(mode==="storefront")return undefined;
 const value=theme.settingsByLayout?.[theme.layoutId]?.builder;
 return value&&typeof value==="object"?value:undefined;
}
export function defaultHomeBlocks(theme:Theme):HomeBlock[]{
 const id=theme.layoutId, options=theme.settingsByLayout?.[id];
 const order=options?.sections??layoutSettings[id].sections;
 const kinds:HomeKind[]=[...order];
 if(id==="vitrine2"){
   if(order.includes("products")&&options?.showCategoryRows!==false)kinds.push("categoryRows");
   if(order.includes("banner"))kinds.push("middleBanner");
   if(order.includes("banner"))kinds.push("bottomBanner");
   if(options?.showShippingBlock!==false)kinds.push("shipping");
   if(options?.showFaqBlock!==false)kinds.push("faq");
 }
 return kinds.map(kind=>{
   const title=kind==="categories"?(id==="classico"?options?.departmentTitle:id==="vitrine2"?options?.categoryTitle:undefined):
     kind==="products"?(id==="classico"?options?.productsTitle:id==="vitrine2"?options?.launchTitle:undefined):undefined;
   return {id:kind,kind,...(title?{title}:{})};
 });
}
export function savedHomeBlocks(theme:Theme,mode?:string):HomeBlock[]|undefined{
 const input=activeBuilder(theme,mode)?.home;
 if(!Array.isArray(input))return undefined;
 const allowed=availableHomeKinds(theme.layoutId),seen=new Set<string>();
 return input.filter(block=>{
   if(!block||typeof block!=="object"||typeof block.id!=="string"||!allowed.includes(block.kind)||seen.has(block.id))return false;
   if(block.kind==="text"?!textBlockId.test(block.id):block.id!==block.kind)return false;
   seen.add(block.id);return true;
 }).slice(0,maxHomeBlocks).map(block=>({id:block.id,kind:block.kind,...(typeof block.title==="string"?{title:block.title.slice(0,120)}:{}),...(block.kind==="text"&&typeof block.text==="string"?{text:block.text.slice(0,2000)}:{})}));
}
export function sectionTitle(theme:Theme,kind:HomeKind,fallback:string,mode?:string):string{
 const value=savedHomeBlocks(theme,mode)?.find(block=>block.kind===kind)?.title;
 return typeof value==="string"&&value.trim()?value.trim().slice(0,120):fallback;
}
export function builderTheme(theme:Theme,mode?:string):Theme{
 const appearance=activeBuilder(theme,mode)?.appearance;
 if(!appearance)return theme;
 return {...theme,
   font:typePairs.some(pair=>pair.id===appearance.font)?appearance.font:theme.font,
   radius:appearance.radius==="sm"||appearance.radius==="md"||appearance.radius==="lg"?appearance.radius:theme.radius,
   buttonStyle:appearance.buttonStyle==="solid"||appearance.buttonStyle==="outline"?appearance.buttonStyle:theme.buttonStyle
 };
}
export function safeVisualProperties(value:unknown):VisualProperties{
 if(!value||typeof value!=="object")return {};
 const raw=value as Record<string,unknown>,out:VisualProperties={};
 for(const key of ["background","color"] as const)if(typeof raw[key]==="string"&&colorPattern.test(raw[key]))out[key]=raw[key];
 for(const [key,min,max] of [["padding",0,80],["radius",0,40],["gap",0,48],["fontSize",12,64],["columns",1,5]] as const){
  const n=raw[key];if(typeof n==="number"&&Number.isInteger(n)&&n>=min&&n<=max)out[key]=n;
 }
 if(typeof raw.font==="string"&&typePairs.some(pair=>pair.id===raw.font))out.font=raw.font;
 if(raw.alignment==="left"||raw.alignment==="center"||raw.alignment==="right")out.alignment=raw.alignment;
 if(typeof raw.hidden==="boolean")out.hidden=raw.hidden;
 return out;
}
