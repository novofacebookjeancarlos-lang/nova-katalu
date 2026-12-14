import {useEffect,useRef,useState} from "react";
import type {Catalog,Product} from "../../../lib/catalog";
import {basketKey,readBasket,sanitizeBasket,writeBasket,type Basket} from "./basket-storage";
type ResolveProducts = (ids: string[], signal: AbortSignal) => Promise<Product[]>;
export function useStoredBasket(catalog:Catalog, resolveProducts?:ResolveProducts, refreshKey?:Catalog){
 const key=basketKey(catalog);
 const [basket,setBasket]=useState<Basket>({cart:{}});
 const current=useRef<Basket>({cart:{}});
 const [ready,setReady]=useState(false);
 const [restorationFailed,setRestorationFailed]=useState(false);
 const [revision,setRevision]=useState(0);
 const [restoredProducts,setRestoredProducts]=useState<Product[]>([]);
 useEffect(()=>{
  const controller = new AbortController();
  setReady(false);
  setRestoredProducts([]);
  async function restore() {
   let next:Basket={cart:{}};
   let remote = false;
   setRestorationFailed(false);
   try {
    const storage = window.sessionStorage;
    if (resolveProducts) {
     const raw = storage.getItem(key);
     const saved = raw && raw.length <= 32768 ? JSON.parse(raw) as Partial<Basket> | null : null;
     const ids = saved?.cart && typeof saved.cart === "object" ? Object.keys(saved.cart) : [];
     const known = new Set(catalog.products.flatMap(product => product.variants.map(variant => variant.id)));
     const missing = ids.filter(id => !known.has(id)).slice(0,50);
     remote = missing.length > 0;
     const extra = remote ? await resolveProducts(missing, controller.signal) : [];
     if (controller.signal.aborted) return;
     setRestoredProducts(extra);
     next = sanitizeBasket(saved,[...catalog.products,...extra]);
    } else next = readBasket(storage,key,catalog.products);
    writeBasket(storage,key,next);
   } catch {
    if (remote) {
     if (!controller.signal.aborted) setRestorationFailed(true);
     return;
    }
   }
   if (!controller.signal.aborted) {
    current.current=next;setBasket(next);setReady(true);
   }
  }
  void restore();
  return () => controller.abort();
 // Paginated shops revalidate the basket when their authoritative first page changes.
 },[key,revision,refreshKey]);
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
 return {...basket,ready,setCart,setRequestKey,restoredProducts,restorationFailed,retryRestoration:()=>setRevision(n=>n+1)};
}
