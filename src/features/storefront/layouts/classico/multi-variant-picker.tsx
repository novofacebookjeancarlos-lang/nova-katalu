import { useId,useState } from "react";
import { ChevronDown,Minus,Plus,ShoppingBag } from "lucide-react";
import { money } from "../../../../lib/brand";
import { productPhoto } from "../../../../lib/product-photo";
import {ProductThumbnail} from "./media";
import {useVariantSelection,type VariantPickerProps} from "../../shared/variant-selection-state";
import "./multi-variant.css";
export function MultiVariantPicker(props:VariantPickerProps){
 const {product,onAddMany,showPrice}=props;
 const [open,setOpen]=useState(false);
 const panel=useId();
 const state=useVariantSelection(props);
 if(!state)return null;
 const {drafts,rows,lines,count,subtotal,allPriced,tooMany,update,inquiry,submit}=state;
 return <section className="mv-picker" data-mv-part="picker">
  <button type="button" className="mv-toggle" data-mv-part="toggle" aria-expanded={open} aria-controls={panel} onClick={()=>setOpen(value=>!value)}><span>Selecionar várias variações</span><ChevronDown size={17} aria-hidden="true"/></button>
  <div id={panel} hidden={!open} className="mv-panel" data-mv-part="panel">
   <p>Escolha quantas unidades deseja de cada opção.</p>
   <div className="mv-rows" data-mv-part="rows">{rows.map(({variant,max,quantity,unit,label})=>{
     return <div key={variant.id} className="mv-row" data-mv-part="row" data-selected={quantity>0}>
       <div className="mv-info" data-mv-part="info">{variant.photo&&<ProductThumbnail src={productPhoto(product,variant)} size={34}/>}<div><strong>{label}</strong><small>{max?showPrice&&unit!=null?money(unit)+" / un.":"Disponível":"Esgotado"}</small></div></div>
       <div className="mv-quantity vt-quantity" data-mv-part="quantity" data-layout-control="classico" data-control-kind="quantity" role="group" aria-label={"Quantidade de "+label}>
        <button type="button" disabled={!quantity} aria-label={"Diminuir "+label} onClick={()=>update(variant.id,quantity-1,max)}><Minus size={15} aria-hidden="true"/></button>
        <input type="number" inputMode="numeric" min={0} max={max} step={1} disabled={!max} aria-label={"Quantidade de "+label} placeholder="0" value={drafts[variant.id]??""} onChange={e=>update(variant.id,e.target.value,max)}/>
        <button type="button" disabled={quantity>=max} aria-label={"Aumentar "+label} onClick={()=>update(variant.id,quantity+1,max)}><Plus size={15} aria-hidden="true"/></button>
       </div>
     </div>;
   })}</div>
   <div className="mv-summary" data-mv-part="summary" aria-live="polite"><span>{count} {count===1?"unidade":"unidades"} · {lines.length} {lines.length===1?"variação":"variações"}</span>{showPrice&&count>0&&allPriced&&<strong>{money(subtotal)}</strong>}</div>
   {tooMany&&<p role="alert">Escolha até 50 variações por pedido.</p>}
   {onAddMany?<button type="button" className="mv-add vt-button" data-mv-part="add" data-layout-control="classico" data-control-kind="button" data-variant="primary" disabled={!count||tooMany} onClick={()=>{if(submit())setOpen(false);}}><ShoppingBag size={17} aria-hidden="true"/> Adicionar selecionados à sacola</button>:
    inquiry?<a className="mv-add vt-button" data-mv-part="add" data-layout-control="classico" data-control-kind="button" data-variant="primary" href={inquiry} target="_blank" rel="noopener noreferrer">Enviar seleção pelo WhatsApp</a>:<button type="button" className="mv-add vt-button" data-mv-part="add" data-layout-control="classico" data-control-kind="button" data-variant="primary" disabled>Enviar seleção pelo WhatsApp</button>}
  </div>
 </section>;
}
