import {type Catalog,defaultTheme} from "../../../lib/catalog.ts";

// The owner's STILLFORM demo photographs, unmodified 645×1000 WebP cut-outs.
const pieces=[
 {folder:"heavyweight-tee",color:"bone",name:"Camiseta Heavyweight — off-white",category:"Camisetas",price:8500,description:"Malha encorpada de 240 g/m², gola canelada e corte reto."},
 {folder:"mariner-long-sleeve",color:"ink-stripe",name:"Mariner — listrada",category:"Camisetas",price:14000,description:"Listras tecidas em fio tinto e gola ampla, manga longa."},
 {folder:"oxford-shirt",color:"pale-blue",name:"Camisa Oxford — azul-claro",category:"Camisas",price:18000,description:"Oxford lavado, gola com botões e bolso no peito."},
 {folder:"lambswool-cardigan",color:"moss",name:"Cardigã de lã — musgo",category:"Tricôs",price:36000,description:"Lã de trama grossa, botões e acabamentos canelados."},
 {folder:"henley",color:"rust",name:"Henley — ferrugem",category:"Camisetas",price:12000,description:"Malha texturizada, manga longa e abertura com três botões."},
 {folder:"fleece-hoodie",color:"grey-marl",name:"Moletom com capuz — cinza",category:"Moletons",price:21000,description:"Moletom de 400 g/m² com capuz duplo e bolso canguru."},
 {folder:"fleece-crew",color:"oat",name:"Moletom Crew — aveia",category:"Moletons",price:19500,description:"Moletom de gola redonda e acabamento canelado."},
 {folder:"heavyweight-tee",color:"black",name:"Camiseta Heavyweight — preta",category:"Camisetas",price:8500,description:"Malha encorpada de 240 g/m², gola canelada e corte reto."},
 {folder:"pique-polo",color:"bottle",name:"Polo Piqué — verde",category:"Camisas",price:14000,description:"Piqué texturizado com gola e abertura de dois botões."},
];
export const stillformDemoPath="/store-demos/premium-masculino/stillform";
export function premiumMenswearDemo():Catalog{
 return {id:"demo",slug:"~premium-masculino",sales_mode:"storefront",theme:{...defaultTheme,layoutId:"premium-masculino",name:"Linha Norte",segment:"Moda masculina",headline:"Roupas que mantêm sua forma.",accent:"#2e2d2a",palette:{background:"#eeeae3",surface:"#e2dbce",text:"#121110",primary:"#2e2d2a",promotion:"#9b3822"},settings:{showPrice:true,showCategories:true,showSearch:true}},categories:[...new Set(pieces.map(p=>p.category))],products:pieces.map((p,i)=>{
  const id="premium-demo-"+i;
  return {id,name:p.name,category:p.category,description:p.description,price_cents:p.price,photos:["front","side","back"].map(view=>`${stillformDemoPath}/products/${p.folder}/${p.color}-${view}.webp`),variants:["P","M","G","GG"].map((label,j)=>({id:id+"-"+j,label,stock:8,price_cents:p.price}))};
 })};
}
