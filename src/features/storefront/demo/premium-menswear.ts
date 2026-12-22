import {type Catalog,defaultTheme} from "../../../lib/catalog.ts";

// The owner's STILLFORM demo photographs, unmodified 645×1000 WebP cut-outs.
const pieces=[
 {folder:"heavyweight-tee",color:"bone",name:"Camiseta Heavyweight",category:"Camisetas",price:8500,description:"Malha encorpada de 240 g/m², gola canelada e corte reto."},
 {folder:"mariner-long-sleeve",color:"ink-stripe",name:"Mariner — listrada",category:"Camisetas",price:14000,description:"Listras tecidas em fio tinto e gola ampla, manga longa."},
 {folder:"oxford-shirt",color:"pale-blue",name:"Camisa Oxford — azul-claro",category:"Camisas",price:18000,description:"Oxford lavado, gola com botões e bolso no peito."},
 {folder:"lambswool-cardigan",color:"moss",name:"Cardigã de lã — musgo",category:"Tricôs",price:36000,description:"Lã de trama grossa, botões e acabamentos canelados."},
 {folder:"henley",color:"rust",name:"Henley — ferrugem",category:"Camisetas",price:12000,description:"Malha texturizada, manga longa e abertura com três botões."},
 {folder:"fleece-hoodie",color:"grey-marl",name:"Moletom com capuz — cinza",category:"Moletons",price:21000,description:"Moletom de 400 g/m² com capuz duplo e bolso canguru."},
 {folder:"fleece-crew",color:"oat",name:"Moletom Crew — aveia",category:"Moletons",price:19500,description:"Moletom de gola redonda e acabamento canelado."},
 {folder:"heavyweight-tee",color:"black",name:"Camiseta Heavyweight",category:"Camisetas",price:8500,description:"Malha encorpada de 240 g/m², gola canelada e corte reto."},
 {folder:"pique-polo",color:"bottle",name:"Polo Piqué — verde",category:"Camisas",price:14000,description:"Piqué texturizado com gola e abertura de dois botões."},
];
export const stillformDemoPath="/store-demos/premium-masculino/stillform";
const colorLabels:Record<string,string>={bone:"Off-white",black:"Preto","ink-stripe":"Marinho e off-white","pale-blue":"Azul claro",moss:"Verde musgo",rust:"Ferrugem","grey-marl":"Cinza claro",oat:"Bege",bottle:"Verde escuro"};
function photos(folder:string,color:string){
 return ["front","side","back"].map(view=>`${stillformDemoPath}/products/${folder}/${color}-${view}.webp`);
}
export function premiumMenswearDemo():Catalog{
 return {id:"demo",slug:"~premium-masculino",sales_mode:"storefront",theme:{...defaultTheme,layoutId:"premium-masculino",name:"Norte Estúdio",segment:"Moda masculina",headline:"Essenciais, feitos para durar.",accent:"#2e4538",palette:{background:"#eeebe4",surface:"#e1ddd2",text:"#242a24",primary:"#2e4538",promotion:"#9b4e32"},settings:{showPrice:true,showCategories:true,showSearch:true}},categories:[...new Set(pieces.map(p=>p.category))],products:pieces.map((p,i)=>{
  const id="premium-demo-"+i;
  // Two original photographic colorways for the heavyweight tee. Every other
  // piece only offers its actual photographed color; no simulated recoloring.
  const colors=p.folder==="heavyweight-tee"?[p.color,p.color==="bone"?"black":"bone"]:[p.color];
  return {id,name:p.name,category:p.category,description:p.description,price_cents:p.price,photos:colors.flatMap(color=>photos(p.folder,color)),variants:colors.flatMap((color,k)=>["P","M","G","GG"].map((size,j)=>({
   id:id+"-"+(k*4+j),label:colorLabels[color]+" / "+size,attributes:{Cor:colorLabels[color]!,Tamanho:size},photo:photos(p.folder,color)[0],stock:8,price_cents:p.price
  })))};
 })};
}
