import { PreviewImage } from "./media";
import { MultiVariantPicker } from "./multi-variant-picker";
import type { AddVariants } from "../../shared/multi-variant";
import { ProductThumbnail } from "./media";
import { productPhoto,productPhotoSources } from "../../../../lib/product-photo";
import { BrandIcon } from "./brand-icon";
import { ProductInformation } from "./product-information";
import type { FooterSettings } from "../../config/footer";
import { Link, useRouterState } from "@tanstack/react-router";
import { ArrowLeft, CheckCircle, Heart, ImageIcon, Minus, Plus, ShoppingBag } from "lucide-react";
import { motion,useReducedMotion } from "motion/react";
import { ProductPhotoZoom } from "./photo-zoom";
import { RippleButton } from "./ripple-button";
import type { ReactNode } from "react";
import { useProductDetailState } from "../../shared/product-detail-state";
import { getDisplayPrice, originalProductPrice as original, displayPriceFacts } from "../../shared/display-price";
export { getDisplayPrice } from "../../shared/display-price";
import { money } from "../../../../lib/brand";
import type { Product, Variant } from "../../../../lib/catalog";
import type { StorefrontSettings } from "../../config/defaults";
import { productInquiry } from "../../shared/contact";
import { ProductImage } from "./media";
import type { AddProduct } from "../../shared/contracts";

export type Segment = "classico" | "colecoes";
export type ItemProps = { product: Product; settings?: StorefrontSettings; segment: Segment; demo: boolean; onAdd?: AddProduct; onAddMany?:AddVariants; phone?: string; onDemoContact?: () => void };
export const segmentLabels: Record<Segment,string> = {classico:"Opções",colecoes:"Tamanho e cor"};
export function Photo({ src, sources, alt, eager, children }: {src?:string|null;sources?:readonly string[];alt:string;eager?:boolean;children?:ReactNode}) {
  return <ProductImage className="seg-photo" src={src} sources={sources} alt={alt} eager={eager}>{children}</ProductImage>;
}
function Price({ product, settings, demo, exact }: Pick<ItemProps,"product"|"settings"|"demo"> & {exact?:number|null}) {
  const facts=displayPriceFacts(product,settings,exact);
  if(!facts)return null;
  const {amount,pix,installments,shown,promotion,installmentAmount}=facts;
  return <div className="seg-prices">
    {promotion && <del>{money(product.price_cents!)}</del>}
    <strong>{money(shown)} {pix>0 && <small>no Pix</small>}</strong>
    {pix>0 && <span>{money(amount)} no cartão</span>}
    {installments>1 && <span>{demo ? `Até ${installments}x de ${money(installmentAmount)}` : `Até ${installments}x no cartão`}</span>}
  </div>;
}
function Promo({product,settings}:Pick<ItemProps,"product"|"settings">) {
  const amount=getDisplayPrice(product);
  return settings && settings.showPromotion!==false && product.price_cents && amount!=null && amount<product.price_cents ?
    <span className="seg-promo">-{Math.floor(100*(product.price_cents-amount)/product.price_cents)}%</span>:null;
}
function Contact({product,phone,onDemoContact,slug,variant,showPrice,quantity,detail=false}:Pick<ItemProps,"product"|"phone"|"onDemoContact"> & {slug:string;variant?:Variant;showPrice?:boolean;quantity?:number;detail?:boolean}) {
  const contact=productInquiry(phone,slug,product,variant,showPrice,quantity);
  const className=detail?"vt-button seg-contact":"seg-contact";
  return contact ? <a className={className} data-layout-control={detail?"colecoes":undefined} data-control-kind={detail?"button":undefined} data-variant={detail?"secondary":undefined} href={contact} target="_blank" rel="noopener noreferrer"><BrandIcon name="whatsapp"/> Consultar no WhatsApp</a> :
    onDemoContact ? <button type="button" className={className} data-layout-control={detail?"colecoes":undefined} data-control-kind={detail?"button":undefined} data-variant={detail?"secondary":undefined} onClick={onDemoContact}><BrandIcon name="whatsapp"/> WhatsApp</button>:null;
}
export function SegmentCard({product,settings,segment,demo,onAdd,phone,onDemoContact,slug,preview,open,favorite,toggleFavorite}:ItemProps & {
  slug:string;preview?:boolean;open:()=>void;favorite:boolean;toggleFavorite:()=>void;
}) {
  const params={slug,product:product.id};
  const available=product.variants.filter(v=>v.stock>0);
  const photo=<Photo sources={productPhotoSources(product)} alt={product.name}/>;
  const name=preview?<button type="button" className="seg-title-button" onClick={open}>{product.name}</button>:
    <Link to="/loja/$slug/produto/$product" params={params}>{product.name}</Link>;
  const buttonText=settings?.addLabel || (segment==="colecoes"?"Escolher":"Adicionar à sacola");
  return <article className="seg-card" data-store-card>
    <div className="seg-card-image">
      {preview?<button className="seg-photo-link" type="button" onClick={open}>{photo}</button>:
        <Link className="seg-photo-link" to="/loja/$slug/produto/$product" params={params} aria-label={"Ver detalhes de "+product.name}>{photo}</Link>}
      <Promo product={product} settings={settings}/>
      <button className="seg-favorite" type="button" aria-label={(favorite?"Remover dos favoritos: ":"Favoritar ")+product.name} aria-pressed={favorite} onClick={toggleFavorite}><Heart size={19}/></button>
    </div>
    <div className="seg-card-body">
      {product.category && <span className="seg-category">{product.category}</span>}
      <h3>{name}</h3>
      <Price product={product} settings={settings} demo={demo}/>
      <div className="seg-card-actions">
        {!available.length ? <button type="button" className="seg-buy" disabled>Esgotado</button> : onAdd && (
          product.variants.length===1 ? <button type="button" className="seg-buy" onClick={()=>onAdd(available[0]!.id)}>{buttonText}</button> :
          preview ? <button type="button" className="seg-buy" onClick={open}>{buttonText}</button> :
          <Link className="seg-buy" to="/loja/$slug/produto/$product" params={params}>{buttonText}</Link>
        )}
        <Contact product={product} phone={phone} slug={slug} showPrice={!!settings} onDemoContact={onDemoContact}/>
      </div>
    </div>
  </article>;
}
export function SegmentDetail({product,settings,segment,demo,onAdd,onAddMany,phone,onDemoContact,favorite=false,toggleFavorite,footer,slug}:ItemProps & {slug:string;favorite?:boolean;toggleFavorite?:()=>void;footer?:FooterSettings}) {
  const reduce=useReducedMotion();
  const requested=useRouterState({select:s=>s.location.searchStr});
  const {id,variant,stock,quantity,photos,active,setPhoto,selectVariant,groups,quantityInput,changeQuantity,editQuantity}=useProductDetailState(product,requested);
  const fashion=segment==="colecoes";
  const groupedOptions=groups?.map(({key,chosen,values})=><fieldset className={"seg-options fashion-options"+(key==="Cor"?" fashion-colors":"")} key={key}>
      <legend>{key}{key==="Cor"&&chosen?": "+chosen:""}</legend>
      {values.map(({value,nextId,swatch,selected})=><button type="button" key={value} className={swatch?"fashion-swatch":undefined} style={swatch?{backgroundColor:swatch}:undefined}
          disabled={!nextId} aria-pressed={selected} aria-label={key+": "+value} title={value} onClick={()=>nextId&&selectVariant(nextId)}>
          {swatch?<span aria-hidden="true" className="fashion-swatch-mark"/>:value}
        </button>)}
    </fieldset>);
  return <article className={"seg-detail"+(fashion?" fashion-detail":"")} data-store-detail>
    <div className="seg-gallery">
      <Photo src={active} sources={photos} alt={product.name} eager>{active&&<ProductPhotoZoom photos={photos} active={active} name={product.name} onSelect={setPhoto}/>}</Photo>
      {photos.length>1 && <div className="seg-thumbs" aria-label="Fotos do produto">
        {photos.map((src,i)=><motion.button whileTap={reduce?undefined:{scale:.94}} key={src} type="button" aria-label={"Ver foto "+(i+1)} aria-pressed={src===active} onClick={()=>setPhoto(src)}><PreviewImage src={src} alt=""/></motion.button>)}
      </div>}
    </div>
    <section className="seg-purchase">
      <span className="seg-category">{product.category}</span>
      <h1>{product.name}</h1>
      <Price product={product} settings={settings} demo={demo} exact={variant?.price_cents ?? original(product)}/>
      {groups ? groupedOptions : (product.variants.length>1 || (variant && variant.label!=="Padrão")) && <fieldset className="seg-options">
        <legend>{segmentLabels[segment]}</legend>
        {product.variants.map(v=><button type="button" key={v.id} disabled={v.stock<=0} aria-pressed={v.id===id}
          onClick={()=>selectVariant(v.id)}>{v.photo && <ProductThumbnail src={productPhoto(product,v)} size={28}/>} {v.label}</button>)}
      </fieldset>}
      <p className="seg-stock" data-available={stock>0} role="status">{stock>0?<><CheckCircle size={17}/> Em estoque</>:"Esgotado"}</p>
      {onAdd && <><div className="seg-qty"><span>Quantidade</span><div className="vt-quantity" data-layout-control="colecoes" data-control-kind="quantity" role="group" aria-label="Quantidade do produto">
        <button type="button" disabled={quantity<=1} aria-label="Diminuir quantidade" onClick={()=>changeQuantity(-1)}><Minus size={16}/></button>
        <input type="number" min={1} max={Math.max(1,stock)} aria-label="Quantidade" placeholder="1" value={quantityInput} onChange={e=>editQuantity(e.target.value)}/>
        <button type="button" disabled={quantity>=Math.min(stock,999)} aria-label="Aumentar quantidade" onClick={()=>changeQuantity(1)}><Plus size={16}/></button>
      </div></div><div className="fashion-purchase-actions">
        {fashion && toggleFavorite && <button type="button" className="vt-button fashion-wishlist" data-layout-control="colecoes" data-control-kind="button" data-variant="secondary" aria-label="Favoritar produto" aria-pressed={favorite} onClick={toggleFavorite}><Heart size={24} fill={favorite?"currentColor":"none"}/></button>}
        <RippleButton className="vt-button seg-buy" data-layout-control="colecoes" data-control-kind="button" data-variant="primary" type="button" disabled={!stock} onClick={()=>variant && onAdd(variant.id,quantity)}><ShoppingBag size={20}/>{stock?(settings?.addLabel || "Adicionar ao carrinho"):"Esgotado"}</RippleButton></div></>}
      {fashion && !onAdd && toggleFavorite && <button type="button" className="vt-button fashion-wishlist" data-layout-control="colecoes" data-control-kind="button" data-variant="secondary" aria-label="Favoritar produto" aria-pressed={favorite} onClick={toggleFavorite}><Heart size={24} fill={favorite?"currentColor":"none"}/></button>}
      <MultiVariantPicker product={product} onAddMany={onAddMany} showPrice={!!settings} phone={phone} slug={slug}/>
      <Contact detail product={product} phone={phone} slug={slug} variant={variant} quantity={quantity} showPrice={!!settings} onDemoContact={onDemoContact}/>
      <ProductInformation product={product} variant={variant} footer={footer}/>
    </section>
  </article>;
}
export function Back({slug,preview,goBack}:{slug:string;preview?:boolean;goBack:()=>void}){
  return preview?<button type="button" className="seg-back" onClick={goBack}><ArrowLeft size={16}/> Voltar à vitrine</button>:
    <Link className="seg-back" to="/loja/$slug" params={{slug}}><ArrowLeft size={16}/> Voltar à vitrine</Link>;
}
