import {defaultTheme,type Catalog} from "../../../lib/catalog.ts";
import manifest from "./football-catalog.json" with {type:"json"};

const base="/store-demos/futebol";
const media=(path:string)=>base+"/"+path;
export function footballDemo():Catalog{
 const categories=manifest.categories;
 return {id:"demo",slug:"~futebol",sales_mode:"storefront",
  theme:{...defaultTheme,layoutId:"premium-showroom",name:"ARQ 90",segment:"Camisas de futebol • demonstração",headline:"Arquibancada 90 — o futebol que você veste",accent:"#b8ef39",palette:{background:"#edeee9",surface:"#f8f9f4",text:"#161917",primary:"#b8ef39",promotion:"#a33c36"},settingsByLayout:{"premium-showroom":{premiumHomeProductIds:manifest.products.slice(0,12).map(p=>p.sku.toLowerCase()),premiumCategoryOrder:categories.map(c=>c.name)}},settings:{showPrice:true,showCategories:true,showSearch:true,announcement:"Loja demonstrativa — sem venda real"}},
  categories:categories.map(c=>c.name),
  products:manifest.products.map(p=>({
   id:p.sku.toLowerCase(),name:p.name,description:p.description,
   category:categories.find(c=>c.external_id===p.category_external_id)?.name,
   price_cents:Math.round(p.price*100),photos:p.images.map(media),
   rail_views:p.rail_views.map(v=>({front:media(v.front),back:media(v.back),hanger:v.hanger})),
   variants:p.variants.map(v=>({id:v.sku.toLowerCase(),label:Object.values(v.combination).join(" / "),attributes:v.combination,stock:v.stock,price_cents:Math.round(p.price*100),photo:media(v.image)}))
  }))};
}
