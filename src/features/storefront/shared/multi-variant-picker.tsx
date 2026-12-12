import { quantityDraft } from "../../../lib/numeric-input";
import { useId,useState } from "react";
import { ChevronDown,Minus,Plus,ShoppingBag } from "lucide-react";
import { money } from "../../../lib/brand";
import type { Product } from "../../../lib/catalog";
import { ProductThumbnail } from "../../../ui/vitrina/product-thumbnail";
import { productPhoto } from "../../../lib/product-photo";
import { whatsappContact,productUrl } from "./contact";
import { boundedQuantity,selectedVariants,type AddVariants,type VariantSelection,maxBasketLines } from "./multi-variant";
import "./multi-variant.css";

export function MultiVariantPicker({product,onAddMany,showPrice,phone,slug}:{product:Product;onAddMany?:AddVariants;showPrice:boolean;phone?:string;slug?:string}){
 const [open,setOpen]=useState(false);
 const [drafts,setDrafts]=useState<Record<string,string>>({});
 const selection:VariantSelection=Object.fromEntries(Object.entries(drafts).map(([id,value])=>[id,Number(value)||0]));
 const panel=useId();
 if(product.variants.length<2||(!onAddMany&&!whatsappContact(phone)))return null;
 const lines=selectedVariants(product,selection);
 const count=lines.reduce((n,line)=>n+line.quantity,0);
 const subtotal=lines.reduce((n,line)=>n+(line.unit??0)*line.quantity,0);
 const allPriced=lines.every(line=>line.unit!=null);
 const tooMany=lines.length>maxBasketLines;
 const update=(id:string,value:string|number,stock:number)=>setDrafts(current=>({...current,[id]:quantityDraft(String(value),stock)}));
 const inquiry=phone&&slug&&count&&!tooMany?whatsappContact(phone,[
   "Olá! Gostaria de comprar estas opções de "+product.name+":",
   ...lines.map(({variant,quantity,unit})=>quantity+" × "+variant.label+(showPrice&&unit!=null?" — "+money(unit*quantity):"")),
   ...(showPrice&&allPriced?["Subtotal: "+money(subtotal)]:[]),
   productUrl(slug,product.id),"Podemos combinar a compra?"
 ].join("\n")):undefined;
 return <section className="mv-picker">
  <button type="button" className="mv-toggle" aria-expanded={open} aria-controls={panel} onClick={()=>setOpen(value=>!value)}><span>Selecionar várias variações</span><ChevronDown size={17} aria-hidden="true"/></button>
  <div id={panel} hidden={!open} className="mv-panel">
   <p>Escolha quantas unidades deseja de cada opção.</p>
   <div className="mv-rows">{product.variants.map(variant=>{
     const max=boundedQuantity(variant.stock,variant.stock),quantity=boundedQuantity(selection[variant.id]??0,variant.stock);
     const unit=variant.price_cents??product.sale_price_cents??product.price_cents;
     const label=variant.label;
     return <div key={variant.id} className="mv-row" data-selected={quantity>0}>
       <div className="mv-info">{variant.photo&&<ProductThumbnail src={productPhoto(product,variant)} size={34}/>}<div><strong>{label}</strong><small>{max?showPrice&&unit!=null?money(unit)+" / un.":"Disponível":"Esgotado"}</small></div></div>
       <div className="mv-quantity vt-quantity" role="group" aria-label={"Quantidade de "+label}>
        <button type="button" disabled={!quantity} aria-label={"Diminuir "+label} onClick={()=>update(variant.id,quantity-1,max)}><Minus size={15} aria-hidden="true"/></button>
        <input type="number" inputMode="numeric" min={0} max={max} step={1} disabled={!max} aria-label={"Quantidade de "+label} placeholder="0" value={drafts[variant.id]??""} onChange={e=>update(variant.id,e.target.value,max)}/>
        <button type="button" disabled={quantity>=max} aria-label={"Aumentar "+label} onClick={()=>update(variant.id,quantity+1,max)}><Plus size={15} aria-hidden="true"/></button>
       </div>
     </div>;
   })}</div>
   <div className="mv-summary" aria-live="polite"><span>{count} {count===1?"unidade":"unidades"} · {lines.length} {lines.length===1?"variação":"variações"}</span>{showPrice&&count>0&&allPriced&&<strong>{money(subtotal)}</strong>}</div>
   {tooMany&&<p role="alert">Escolha até 50 variações por pedido.</p>}
   {onAddMany?<button type="button" className="mv-add vt-button" data-variant="primary" disabled={!count||tooMany} onClick={()=>{if(onAddMany(Object.fromEntries(lines.map(line=>[line.variant.id,line.quantity])))){setDrafts({});setOpen(false);}}}><ShoppingBag size={17} aria-hidden="true"/> Adicionar selecionados à sacola</button>:
    inquiry?<a className="mv-add vt-button" data-variant="primary" href={inquiry} target="_blank" rel="noopener noreferrer">Enviar seleção pelo WhatsApp</a>:<button type="button" className="mv-add vt-button" data-variant="primary" disabled>Enviar seleção pelo WhatsApp</button>}
  </div>
 </section>;
}
