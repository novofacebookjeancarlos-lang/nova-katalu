import {type Catalog,defaultTheme} from "../../../lib/catalog.ts";

// Original generated catalogue imagery for the demonstration only. No customer records.
const pieces=[
 {name:"Camiseta Essential",category:"Camisetas",price:8990,description:"Camiseta preta de algodão, gola redonda e corte reto."},
 {name:"Moletom Canvas",category:"Moletons",price:18990,description:"Moletom creme com capuz e bolso frontal."},
 {name:"Camisa Field",category:"Camisas",price:15990,description:"Sobrecamisa verde oliva, manga longa e dois bolsos."},
 {name:"Jeans Straight",category:"Calças",price:17990,description:"Jeans índigo de corte reto."},
 {name:"Bermuda Coast",category:"Bermudas",price:11990,description:"Bermuda bege com bolsos laterais."},
 {name:"Jaqueta Transit",category:"Jaquetas",price:24990,description:"Jaqueta bomber marrom com fechamento em zíper."},
];
export function premiumMenswearDemo():Catalog{
 return {id:"demo",slug:"~premium-masculino",sales_mode:"storefront",theme:{...defaultTheme,layoutId:"premium-masculino",name:"Linha Norte",segment:"Moda masculina",headline:"Essenciais da temporada",accent:"#2c382c",settings:{showPrice:true,showCategories:true,showSearch:true}},categories:pieces.map(p=>p.category),products:pieces.map((p,i)=>{
  const id="premium-demo-"+i;
  const sizes=i===3||i===4?["38","40","42","44"]:["P","M","G","GG"];
  return {id,name:p.name,category:p.category,description:p.description,price_cents:p.price,photos:["front","side","back"].map(view=>`/store-demos/premium-masculino/angles/peca-${i}-${view}.webp`),variants:sizes.map((label,j)=>({id:id+"-"+j,label,stock:8,price_cents:p.price}))};
 })};
}

