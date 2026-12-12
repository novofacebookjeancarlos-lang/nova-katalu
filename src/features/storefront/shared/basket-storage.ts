import type {Catalog,Product} from "../../../lib/catalog.ts";
import {boundedQuantity,maxBasketLines} from "./multi-variant.ts";
export type Basket={cart:Record<string,number>;requestKey?:string};
type StorageLike=Pick<Storage,"getItem"|"setItem"|"removeItem">;
export const basketKey=(catalog:Pick<Catalog,"id"|"slug">)=>"kataluu:basket:v1:"+encodeURIComponent(catalog.id)+":"+encodeURIComponent(catalog.slug);
export function sanitizeBasket(value:unknown,products:readonly Product[]):Basket{
 const empty:Basket={cart:{}};
 if(!value||typeof value!=="object"||Array.isArray(value))return empty;
 const stored=value as Partial<Basket>;
 if(!stored.cart||typeof stored.cart!=="object"||Array.isArray(stored.cart))return empty;
 const stock=new Map(products.flatMap(p=>p.variants.map(v=>[v.id,v.stock] as const)));
 const entries=Object.entries(stored.cart);
 const valid=entries.flatMap(([id,n])=>{
  if(!stock.has(id)||!Number.isSafeInteger(n)||n<=0)return [];
  const quantity=boundedQuantity(n,stock.get(id)!);
  return quantity>0?[[id,quantity] as const]:[];
 }).slice(0,maxBasketLines);
 const unchanged=entries.length===valid.length&&valid.every(([id,n])=>stored.cart![id]===n);
 return {cart:Object.fromEntries(valid),requestKey:unchanged&&valid.length>0&&typeof stored.requestKey==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(stored.requestKey)?stored.requestKey:undefined};
}
export function readBasket(storage:StorageLike,key:string,products:readonly Product[]):Basket{
 try{const raw=storage.getItem(key);return raw&&raw.length<=32768?sanitizeBasket(JSON.parse(raw),products):{cart:{}};}catch{return {cart:{}};}
}
export function writeBasket(storage:StorageLike,key:string,basket:Basket){
 try{if(Object.keys(basket.cart).length)storage.setItem(key,JSON.stringify(basket));else storage.removeItem(key);}catch{/* Browsers may disable storage. */}
}
