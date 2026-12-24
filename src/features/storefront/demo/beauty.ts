import {defaultTheme,type Catalog,type Product} from "../../../lib/catalog.ts";
const base="/store-demos/beauty/";
type DemoItem={id:string;name:string;category:string;description:string;price:number;photos:string[];label:string};
const cosmetics:DemoItem[]=[
 {id:"rosewood",name:"Rosewood",category:"Batons",description:"Rosa amadeirado, acabamento acetinado e textura cremosa.",price:7990,photos:["rosewood.webp"],label:"3,5 g"},
 {id:"cherry-veil",name:"Cherry Veil",category:"Batons",description:"Vermelho intenso com acabamento luminoso.",price:7990,photos:["cherry-veil.webp"],label:"3,5 g"},
 {id:"nude-muse",name:"Nude Muse",category:"Batons",description:"Nude quente com acabamento aveludado.",price:7990,photos:["nude-muse.webp"],label:"3,5 g"},
 {id:"glaze-oil",name:"Glaze Oil",category:"Lábios",description:"Óleo labial com brilho delicado.",price:6990,photos:["glaze-oil.webp"],label:"5 ml"},
 {id:"petal-blush",name:"Petal Blush",category:"Face",description:"Toque rosado com acabamento suave.",price:9990,photos:["petal-blush.webp"],label:"8 g"},
 {id:"noir-lash",name:"Noir Lash",category:"Olhos",description:"Máscara preta para destacar os cílios.",price:8990,photos:["noir-lash.webp"],label:"10 ml"},
];
const perfumes:DemoItem[]=[
 {id:"ruby-passion",name:"Ruby Passion",category:"Florais",description:"Rosas vermelhas, romã e um fundo de almíscar.",price:16000,photos:["ruby-passion-bottle.webp","ruby-passion-bg.webp"],label:"50 ml"},
 {id:"oud-wood",name:"Oud Wood",category:"Amadeirados",description:"Oud, sândalo cremoso e âmbar quente.",price:19900,photos:["oud-wood-bottle.webp","oud-wood-bg.webp"],label:"50 ml"},
 {id:"lavender-blossom",name:"Lavender Blossom",category:"Florais",description:"Lavanda, eucalipto e pétalas brancas.",price:14900,photos:["lavender-blossom-bottle.webp","lavender-blossom-bg.webp"],label:"50 ml"},
 {id:"blue-wave",name:"Blue Wave",category:"Frescos",description:"Brisa marinha, bergamota e almíscar.",price:17900,photos:["blue-wave-bottle.webp","blue-wave-bg.webp"],label:"50 ml"},
];
function products(items:DemoItem[]):Product[]{return items.map(p=>({id:p.id,name:p.name,description:p.description,category:p.category,price_cents:p.price,photos:p.photos.map(path=>base+path),variants:[{id:p.id+"-variant",label:p.label,stock:15,price_cents:null}]}));}
export function beautyDemo(kind:"cosmeticos"|"perfumaria"):Catalog{
 const perfume=kind==="perfumaria";
 return {id:"demo",slug:"~premium-"+kind,sales_mode:"storefront",
  theme:{...defaultTheme,layoutId:perfume?"premium-perfumaria":"premium-cosmeticos",name:perfume?"Fruitivo":"Lumière",segment:perfume?"Perfumaria":"Beauty Atelier",
   headline:perfume?"Fragrâncias da natureza":"Cor que fala por você.",font:perfume?"contemporaneo":"editorial",
   accent:perfume?"#6e0f1c":"#7b293f",palette:perfume?{background:"#fff8f3",surface:"#ffffff",text:"#2e1c12",primary:"#6e0f1c",promotion:"#ad2337"}:{background:"#fbf7f3",surface:"#fffaf7",text:"#2a1719",primary:"#7b293f",promotion:"#ab3453"},
   settings:{showPrice:true,showSearch:true,showCategories:true,announcement:"Loja demonstrativa — sem vendas reais"}},
  products:products(perfume?perfumes:cosmetics)};
}
