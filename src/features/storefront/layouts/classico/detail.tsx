import { PreviewImage } from "./media";
import { MultiVariantPicker } from "./multi-variant-picker";
import type { AddVariants } from "../../shared/multi-variant";
import { ProductThumbnail } from "./media";
import { productPhoto,productPhotoSources } from "../../../../lib/product-photo";
import { BrandIcon } from "./brand-icon";
import { ProductInformation } from "./product-information";
import "./detail.css";
import type { FooterSettings } from "../../config/footer";
import { Link, useRouterState } from "@tanstack/react-router";
import { ArrowLeft, CheckCircle, Minus, Plus, ShoppingBag } from "lucide-react";
import { motion,useReducedMotion } from "motion/react";
import { ProductPhotoZoom } from "./photo-zoom";
import { RippleButton } from "./ripple-button";
import type { ReactNode } from "react";
import { useProductDetailState } from "../../shared/product-detail-state";
import { originalProductPrice as original, displayPriceFacts } from "../../shared/display-price";
import { money } from "../../../../lib/brand";
import type { Product, Variant } from "../../../../lib/catalog";
import type { StorefrontSettings } from "../../config/defaults";
import { productInquiry } from "../../shared/contact";
import { ProductImage } from "./media";
import type { AddProduct } from "../../shared/contracts";

type ItemProps={product:Product;settings?:StorefrontSettings;demo:boolean;onAdd?:AddProduct;onAddMany?:AddVariants;phone?:string;onDemoContact?:()=>void};
export function Photo({ src, sources, alt, eager, children }: {src?:string|null;sources?:readonly string[];alt:string;eager?:boolean;children?:ReactNode}) {
  return <ProductImage className="seg-photo classic-photo" src={src} sources={sources} alt={alt} eager={eager}>{children}</ProductImage>;
}
function Price({ product, settings, demo, exact }: Pick<ItemProps,"product"|"settings"|"demo"> & {exact?:number|null}) {
  const facts=displayPriceFacts(product,settings,exact);
  if(!facts)return null;
  const {amount,pix,installments,shown,promotion,installmentAmount}=facts;
  return <div className="seg-prices classic-prices">
    {promotion && <del>{money(product.price_cents!)}</del>}
    <strong>{money(shown)} {pix>0 && <small>no Pix</small>}</strong>
    {pix>0 && <span>{money(amount)} no cartão</span>}
    {installments>1 && <span>{demo ? `Até ${installments}x de ${money(installmentAmount)}` : `Até ${installments}x no cartão`}</span>}
  </div>;
}
function Contact({product,phone,onDemoContact,slug,variant,showPrice,quantity,detail=false}:Pick<ItemProps,"product"|"phone"|"onDemoContact"> & {slug:string;variant?:Variant;showPrice?:boolean;quantity?:number;detail?:boolean}) {
  const contact=productInquiry(phone,slug,product,variant,showPrice,quantity);
  const className=detail?"vt-button seg-contact classic-detail-contact":"seg-contact classic-detail-contact";
  return contact ? <a className={className} data-layout-control={detail?"classico":undefined} data-control-kind={detail?"button":undefined} data-variant={detail?"secondary":undefined} href={contact} target="_blank" rel="noopener noreferrer"><BrandIcon name="whatsapp"/> Consultar no WhatsApp</a> :
    onDemoContact ? <button type="button" className={className} data-layout-control={detail?"classico":undefined} data-control-kind={detail?"button":undefined} data-variant={detail?"secondary":undefined} onClick={onDemoContact}><BrandIcon name="whatsapp"/> WhatsApp</button>:null;
}
export function ClassicDetail({product,settings,demo,onAdd,onAddMany,phone,onDemoContact,footer,slug}:ItemProps & {slug:string;footer?:FooterSettings}) {
  const reduce=useReducedMotion();
  const requested=useRouterState({select:s=>s.location.searchStr});
  const {id,variant,stock,quantity,photos,active,setPhoto,selectVariant,groups,quantityInput,changeQuantity,editQuantity}=useProductDetailState(product,requested);
  const groupedOptions=groups?.map(({key,chosen,values})=><fieldset className={"seg-options classic-options fashion-options"+(key==="Cor"?" fashion-colors":"")} key={key}>
      <legend>{key}{key==="Cor"&&chosen?": "+chosen:""}</legend>
      {values.map(({value,nextId,swatch,selected})=><button type="button" key={value} className={swatch?"fashion-swatch classic-swatch":undefined} style={swatch?{backgroundColor:swatch}:undefined}
          disabled={!nextId} aria-pressed={selected} aria-label={key+": "+value} title={value} onClick={()=>nextId&&selectVariant(nextId)}>
          {swatch?<span aria-hidden="true" className="fashion-swatch-mark classic-swatch-mark"/>:value}
        </button>)}
    </fieldset>);
  return <article className="seg-detail classic-detail" data-store-detail>
    <div className="seg-gallery classic-gallery">
      <Photo src={active} sources={photos} alt={product.name} eager>{active&&<ProductPhotoZoom photos={photos} active={active} name={product.name} onSelect={setPhoto}/>}</Photo>
      {photos.length>1 && <div className="seg-thumbs classic-thumbs" aria-label="Fotos do produto">
        {photos.map((src,i)=><motion.button whileTap={reduce?undefined:{scale:.94}} key={src} type="button" aria-label={"Ver foto "+(i+1)} aria-pressed={src===active} onClick={()=>setPhoto(src)}><PreviewImage src={src} alt=""/></motion.button>)}
      </div>}
    </div>
    <section className="seg-purchase classic-purchase">
      <span className="seg-category classic-category">{product.category}</span>
      <h1>{product.name}</h1>
      <Price product={product} settings={settings} demo={demo} exact={variant?.price_cents ?? original(product)}/>
      {groups ? groupedOptions : (product.variants.length>1 || (variant && variant.label!=="Padrão")) && <fieldset className="seg-options classic-options">
        <legend>Opções</legend>
        {product.variants.map(v=><button type="button" key={v.id} disabled={v.stock<=0} aria-pressed={v.id===id}
          onClick={()=>selectVariant(v.id)}>{v.photo && <ProductThumbnail src={productPhoto(product,v)} size={28}/>} {v.label}</button>)}
      </fieldset>}
      <p className="seg-stock classic-stock" data-available={stock>0} role="status">{stock>0?<><CheckCircle size={17}/> Em estoque</>:"Esgotado"}</p>
      {onAdd && <><div className="seg-qty classic-qty"><span>Quantidade</span><div className="vt-quantity" data-layout-control="classico" data-control-kind="quantity" role="group" aria-label="Quantidade do produto">
        <button type="button" disabled={quantity<=1} aria-label="Diminuir quantidade" onClick={()=>changeQuantity(-1)}><Minus size={16}/></button>
        <input type="number" min={1} max={Math.max(1,stock)} aria-label="Quantidade" placeholder="1" value={quantityInput} onChange={e=>editQuantity(e.target.value)}/>
        <button type="button" disabled={quantity>=Math.min(stock,999)} aria-label="Aumentar quantidade" onClick={()=>changeQuantity(1)}><Plus size={16}/></button>
      </div></div><div className="fashion-purchase-actions classic-purchase-actions">
        <RippleButton className="vt-button seg-buy classic-detail-buy" data-layout-control="classico" data-control-kind="button" data-variant="primary" type="button" disabled={!stock} onClick={()=>variant && onAdd(variant.id,quantity)}><ShoppingBag size={20}/>{stock?(settings?.addLabel || "Adicionar ao carrinho"):"Esgotado"}</RippleButton></div></>}
      <MultiVariantPicker product={product} onAddMany={onAddMany} showPrice={!!settings} phone={phone} slug={slug}/>
      <Contact detail product={product} phone={phone} slug={slug} variant={variant} quantity={quantity} showPrice={!!settings} onDemoContact={onDemoContact}/>
      <ProductInformation product={product} variant={variant} footer={footer}/>
    </section>
  </article>;
}
export function Back({slug,preview,goBack}:{slug:string;preview?:boolean;goBack:()=>void}){
  return preview?<button type="button" className="seg-back classic-back" onClick={goBack}><ArrowLeft size={16}/> Voltar à vitrine</button>:
    <Link className="seg-back classic-back" to="/loja/$slug" params={{slug}}><ArrowLeft size={16}/> Voltar à vitrine</Link>;
}
