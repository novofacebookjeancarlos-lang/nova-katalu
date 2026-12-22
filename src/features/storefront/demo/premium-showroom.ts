import {defaultTheme,type Catalog} from "../../../lib/catalog.ts";
import {PRODUCTS} from "../layouts/premium-showroom/data/products.ts";
const titles=["Camiseta Box Heavyweight","Moletom Acid Wash","Regata Painted Logo","Camisa de Futebol 09","Camiseta Thermal Manga Longa","Moletom Pigment Dye","Regata Ripped Muscle","Camiseta Studio Crest"];
export function premiumShowroomDemo():Catalog {
 return {id:"demo",slug:"~premium-showroom",sales_mode:"storefront",theme:{...defaultTheme,layoutId:"premium-showroom",name:"OVERHANG",segment:"Streetwear e futebol",accent:"#39ff14",palette:{background:"#f4f4f2",surface:"#fbfbf9",text:"#0b0b0b",primary:"#39ff14",promotion:"#bd362b"}},products:PRODUCTS.map((p,i)=>{
   const id="showroom-demo-"+p.id;
   return {id,name:titles[i]??p.title,description:"Peça ilustrativa da coleção demonstrativa.",category:p.kind==="jersey"?"Futebol":p.kind==="hoodie"?"Moletons":"Camisetas",price_cents:(p.price??0)*100,photos:[],variants:p.colors.flatMap(c=>["P","M","G","GG"].map(size=>({id:id+"-"+c.id+"-"+size,label:c.name+" / "+size,attributes:{Cor:c.name,Tamanho:size},stock:8,price_cents:(p.price??0)*100})))};
 })};
}
