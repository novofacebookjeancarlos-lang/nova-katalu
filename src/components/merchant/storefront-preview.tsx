import { useEffect, useRef, useState } from "react";
import type { Catalog } from "../../lib/catalog";
import { Storefront } from "../../features/storefront/storefront";
import { findVisualArea } from "../../features/storefront/config/builder-visuals";
import { appendVariants,type VariantSelection } from "../../features/storefront/shared/multi-variant";
import { ShoppingBag } from "../../features/storefront/shared/bag";
import { useBagDialog } from "../../features/storefront/shared/use-bag-dialog";

export function StorefrontPreview({ catalog, device,onVisualSelect }: { catalog: Catalog; device?: "desktop" | "tablet" | "mobile";onVisualSelect?:(area:string)=>void }) {
  const viewport=useRef<HTMLDivElement>(null);
  const [available,setAvailable]=useState(0);
  useEffect(()=>{const el=viewport.current;if(!el)return;const sync=()=>setAvailable(el.clientWidth);sync();const observer=new ResizeObserver(sync);observer.observe(el);return ()=>observer.disconnect();},[]);
  const width=device==="desktop"?1280:device==="tablet"?768:device==="mobile"?390:undefined;
  const scale=width&&available?Math.min(1,available/width):1;
  const dialog = useBagDialog();
  const [cart, setCart] = useState<Record<string, number>>({});
  const [message, setMessage] = useState("");
  const opening = dialog.open;
  function addVariants(selection:VariantSelection){const result=appendVariants(catalog.products,cart,selection);if(!result.ok){setMessage(result.message);opening();return false;}setCart(result.cart);setMessage("");opening();return true;}
  return <div ref={viewport} className="pt-storefront-preview-viewport"><div className="pt-storefront-preview-canvas" style={width?{width,maxWidth:"none",zoom:scale}:undefined} onClickCapture={onVisualSelect?event=>{if(!(event.target instanceof Element))return;const area=findVisualArea(catalog.theme.layoutId,event.target,event.currentTarget);if(area){event.preventDefault();event.stopPropagation();onVisualSelect(area);}}:undefined}>
    <Storefront catalog={catalog} preview onOpenBag={opening} onAdd={(id,quantity=1)=>{addVariants({[id]:quantity});}} onAddMany={addVariants} cartCount={Object.values(cart).reduce((total, amount) => total + amount, 0)} />
    <ShoppingBag dialog={dialog} catalog={{ ...catalog, id: "demo" }} cart={cart} busy={false}
      change={(id, quantity) => { setCart(current => ({ ...current, [id]: quantity })); setMessage(""); }}
      order={event => { event.preventDefault(); setMessage("Pedido simulado na prévia."); }} message={message} whatsapp="" />
  </div></div>;
}
