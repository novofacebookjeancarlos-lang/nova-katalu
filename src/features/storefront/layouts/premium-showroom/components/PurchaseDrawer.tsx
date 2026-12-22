import {AnimatePresence,motion} from "motion/react";
import {X} from "lucide-react";
import {useId,useRef,useEffect} from "react";
import type {Product as CatalogProduct} from "../../../../../lib/catalog";
import type {StorefrontProps} from "../../../shared/contracts";
import {useProductDetailState} from "../../../shared/product-detail-state";
import {displayPriceFacts,variantUnitPrice} from "../../../shared/display-price";
import {productInquiry} from "../../../shared/contact";
import {money} from "../../../../../lib/brand";
import {useDialog} from "../hooks/useDialog";
import {FADE,RoundButton,SHEET} from "./ui";
import {GarmentArt} from "../garment/GarmentArt";
import type {Product,Colorway} from "../data/products";
import {colorName} from "../catalog-adapter";
import type {StorefrontSettings} from "../../../config/defaults";

type Props={product:CatalogProduct;art:Product;color:Colorway;catalog:StorefrontProps["catalog"];pricing?:StorefrontSettings;phone?:string;onAdd?:StorefrontProps["onAdd"];onAddMany?:StorefrontProps["onAddMany"];onClose:()=>void;onColor:(id:string)=>void;requested:string};
export function PurchaseDrawer(props:Props){
 const {product,art,color,catalog,pricing,phone,onAdd,onAddMany,onClose,onColor,requested}=props;
 const panel=useRef<HTMLDivElement>(null),title=useId();
 const state=useProductDetailState(product,requested);
 const selectedColor=state.variant?colorName(state.variant):undefined;
 useEffect(()=>{
  const matches=product.variants.filter(v=>colorName(v)===color.name);
  const v=matches.find(v=>v.stock>0)??matches[0];
  if(v&&selectedColor!==color.name)state.selectVariant(v.id);
 },[color.name]); // selection is synchronized when arriving from the original rail
 useDialog(true,panel,onClose);
 const price=displayPriceFacts(product,pricing,variantUnitPrice(product,state.variant));
 const contact=productInquiry(phone,catalog.slug,product,state.variant,!!pricing,state.quantity);
 function choose(id:string){
  state.selectVariant(id);
  const v=product.variants.find(item=>item.id===id);
  const match=v&&art.colors.find(c=>c.name===colorName(v));
  if(match)onColor(match.id);
 }
 function add(){
  if(!state.variant||state.stock<=0)return;
  if(onAddMany){if(!onAddMany({[state.variant.id]:state.quantity}))return;}
  else onAdd?.(state.variant.id,state.quantity);
  onClose();
 }
 return <div className="absolute inset-0 z-50">
  <motion.div aria-hidden className="absolute inset-0 bg-black/25" variants={FADE} initial="hidden" animate="shown" exit="hidden" onClick={onClose}/>
  <motion.div ref={panel} role="dialog" aria-modal="true" aria-labelledby={title} className="absolute inset-y-0 right-0 flex w-full max-w-[440px] flex-col bg-[#fbfbf9] text-black shadow-2xl" initial={{x:"100%"}} animate={{x:0}} exit={{x:"100%"}} transition={SHEET}>
   <header className="flex h-16 shrink-0 items-center justify-between border-b border-black/10 pl-5 pr-2">
    <h2 id={title} className="text-xs font-semibold uppercase tracking-[0.2em]">Disponibilidade</h2><RoundButton label="Fechar" onClick={onClose}><X size={18}/></RoundButton>
   </header>
   <AnimatePresence mode="wait"><motion.div key={product.id} className="sr-buy" initial={{opacity:0,x:16}} animate={{opacity:1,x:0}} exit={{opacity:0,x:-16}} transition={{duration:.18}}>
    <div className="flex gap-4 items-center"><GarmentArt product={art} color={color} className="w-24 h-32"/><div><h3 className="font-semibold">{product.name}</h3>{price&&<p>{money(price.shown)}{price.pix>0?" no Pix":""}</p>}{product.description&&<p className="text-xs">{product.description}</p>}</div></div>
    {state.showOptions&&state.optionGroups.map(g=><fieldset key={g.key}><legend>{g.key}</legend><div className="sr-buy-options">{g.values.map(v=><button key={v.value} type="button" aria-pressed={v.selected} disabled={!v.nextId} onClick={()=>v.nextId&&choose(v.nextId)}>{v.value}</button>)}</div></fieldset>)}
    {(onAdd||onAddMany||contact)&&<><label className="flex items-center justify-between gap-3">Quantidade <input className="border rounded px-3 h-11 w-24" type="number" min={1} max={state.quantityInputMax} value={state.quantityInput} placeholder="1" onChange={e=>state.editQuantity(e.target.value)}/></label>
    <p role="status">{state.stock>0?"Disponível":"Esgotado"}</p>
    {(onAdd||onAddMany)&&<button type="button" className="sr-buy-action" disabled={!state.variant||!state.stock} onClick={add}>{catalog.theme.settings?.addLabel||"Adicionar à sacola"}</button>}
    {contact&&<a className="sr-buy-action" href={contact} target="_blank" rel="noopener noreferrer">Consultar pelo WhatsApp</a>}</>}
   </motion.div></AnimatePresence>
  </motion.div>
 </div>;
}
