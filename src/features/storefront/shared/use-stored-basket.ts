import {useEffect,useRef,useState} from "react";
import type {Catalog} from "../../../lib/catalog";
import {basketKey,readBasket,writeBasket,type Basket} from "./basket-storage";
export function useStoredBasket(catalog:Catalog){
 const key=basketKey(catalog);
 const [basket,setBasket]=useState<Basket>({cart:{}});
 const current=useRef<Basket>({cart:{}});
 const [ready,setReady]=useState(false);
 useEffect(()=>{
  let next:Basket={cart:{}};
  try{next=readBasket(window.sessionStorage,key,catalog.products);writeBasket(window.sessionStorage,key,next);}catch{}
  current.current=next;setBasket(next);setReady(true);
 // ShopContent is keyed by tenant and slug. Restore only on entry, never overwrite an active basket on revalidation.
 },[key]);
 function commit(next:Basket){
  current.current=next;
  try{writeBasket(window.sessionStorage,key,next);}catch{}
  setBasket(next);
 }
 function setCart(value:Basket["cart"]|((previous:Basket["cart"])=>Basket["cart"])){
  const cart=typeof value==="function"?value(current.current.cart):value;
  commit({cart}); // Any basket mutation invalidates the previous order idempotency key.
 }
 function setRequestKey(requestKey:string|undefined){commit({...current.current,requestKey});}
 return {...basket,ready,setCart,setRequestKey};
}
