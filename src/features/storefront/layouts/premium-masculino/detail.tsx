import {useEffect,type CSSProperties} from "react";
import {useRouterState} from "@tanstack/react-router";
import {ShoppingBag,Minus,Plus,Check,RotateCw,ArrowUpRight} from "lucide-react";
import type {Catalog,Product} from "../../../../lib/catalog";
import {money} from "../../../../lib/brand";
import type {StorefrontProps} from "../../shared/contracts";
import type {StorefrontSettings} from "../../config/defaults";
import {useProductDetailState} from "../../shared/product-detail-state";
import {discountFacts,displayPriceFacts,variantUnitPrice} from "../../shared/display-price";
import {productInquiry} from "../../shared/contact";
import {usePrivatePreviewState} from "../../../security-foundation/private-preview-state";
import {publicMediaPath} from "../../../security-foundation/private-preview-path";
import {ProductImage} from "./photo";
import {railMedia} from "./rail-media";
import {StandaloneGarmentDetail,type RailGarment,type RailDetailContext} from "./stillform/product-rail-gallery";

export function Price({product,settings,exact}:{product:Product;settings?:StorefrontSettings;exact?:number|null}){
 const p=displayPriceFacts(product,settings,exact);
 if(!p)return null;
 const discount=discountFacts(product.price_cents,p.amount,p.promotion);
 return <div className="pm-price" data-promotion={p.promotion}>
  {p.promotion&&<div className="pm-price-before"><del>{money(product.price_cents!)}</del><span className="pm-price-discount">{discount.percent>0?"−"+discount.percent+"%":"Oferta"}</span></div>}
  <strong>{money(p.shown)}{p.pix>0&&<span className="pm-price-method"> no Pix</span>}</strong>
  {p.pix>0&&<small>{money(p.amount)} no cartão</small>}{p.installments>1&&<small>Até {p.installments}x no cartão</small>}
 </div>;
}

export function garment(product:Product):RailGarment{
 const media=railMedia(product);
 return {id:product.id,name:product.name,description:product.description,hangerIncluded:media.hangerIncluded,image:media.front?publicMediaPath(media.front):undefined,sideImage:media.side?publicMediaPath(media.side):undefined,backImage:media.back?publicMediaPath(media.back):undefined};
}

export type PurchaseProps={catalog:Catalog;product:Product;pricing?:StorefrontSettings;phone?:string;onAdd?:StorefrontProps["onAdd"];onAddMany?:StorefrontProps["onAddMany"];demo?:boolean};
type State=ReturnType<typeof useProductDetailState>;
function VariantChoices({state}:{state:State}){
 if(!state.showOptions)return null;
 return <div className="pm-buy-options">{state.optionGroups.map(group=><fieldset key={group.key}>
  <legend>{group.key}{group.key==="Cor"&&group.chosen&&<span> · {group.chosen}</span>}</legend>
  <div className={group.key==="Cor"?"pm-buy-colors":"pm-buy-sizes"}>
   {group.values.map(v=><button key={v.value} type="button" aria-label={group.key==="Cor"?"Cor: "+v.value:undefined} aria-pressed={v.selected} disabled={!v.nextId} onClick={()=>v.nextId&&state.selectVariant(v.nextId)}>
    {group.key==="Cor"&&v.swatch&&<span aria-hidden="true" className="pm-color-sample" style={{backgroundColor:v.swatch}}/>}
    <span>{v.value}</span>{group.key==="Cor"&&v.selected&&<Check size={15} aria-hidden="true"/>}
   </button>)}
  </div>
 </fieldset>)}</div>;
}
function PhotoChoices({state,context,angleMedia}:{state:State;context:RailDetailContext;angleMedia:boolean}){
 if(angleMedia&&context.hasBack)return <div role="group" aria-label="Vistas da peça" className="pm-sf-views pm-purchase-views">
  {(["front","back"] as const).map(face=><button key={face} type="button" aria-pressed={context.side===face} onClick={()=>context.turnTo(face)} className="pm-view-choice">{face==="back"&&<RotateCw size={16} aria-hidden="true"/>}{face==="front"?"Frente":"Costas"}</button>)}
 </div>;
 if(!angleMedia&&state.photos.length>1)return <div className="pm-purchase-photos" role="group" aria-label="Fotos do produto">{state.photos.map((src,i)=><button type="button" key={src} aria-label={"Ver foto "+(i+1)} aria-pressed={state.active===src} onClick={()=>state.setPhoto(src)}><ProductImage src={src} alt=""/></button>)}</div>;
 return null;
}

/** Same state, price and stock authority used by the canonical storefront.
 *  Both lifted rail and shared product URL render this one purchase panel. */
export function PurchasePanel({catalog,product,pricing,phone,onAdd,onAddMany,context,fromRail}:PurchaseProps&{context:RailDetailContext;fromRail:boolean}){
 const requested=useRouterState({select:s=>s.location.searchStr});
 const state=useProductDetailState(product,requested);
 const media=railMedia(product,state.active);
 const front=usePrivatePreviewState(media.front),back=usePrivatePreviewState(media.back),side=usePrivatePreviewState(media.side);
 const {setMedia}=context;
 useEffect(()=>{
  if(front.state==="loading"||back.state==="loading"||side.state==="loading"){setMedia({image:undefined,backImage:undefined,sideImage:undefined,hangerIncluded:media.hangerIncluded});return;}
  setMedia({image:front.url,backImage:back.url,sideImage:side.url,hangerIncluded:media.hangerIncluded});
 },[front.state,front.url,back.state,back.url,side.state,side.url,setMedia,media.hangerIncluded]);
 const contact=productInquiry(phone,catalog.slug,product,state.variant,!!pricing,state.quantity);
 const title=product.name;
 const canAdd=Boolean(onAddMany||onAdd);
 function add(){
  if(!state.variant||state.stock<=0)return;
  // The canonical bag validates availability and provides success/error.
  // Closing the inspection avoids layering two product/checkout dialogs.
  if(onAddMany){if(!onAddMany({[state.variant.id]:state.quantity}))return;}
  else onAdd?.(state.variant.id,state.quantity);
  context.close();
 }
 return <div className="pm-purchase" data-store-detail>
  <div className="pm-purchase-title">
   {product.category&&<p className="pm-purchase-category">{product.category}{fromRail?" · "+(context.index+1)+" de "+context.total:""}</p>}
   <h1 id={context.titleId}>{title}</h1>
   <Price product={product} settings={pricing} exact={variantUnitPrice(product,state.variant)}/>
  </div>
  <PhotoChoices state={state} context={context} angleMedia={media.angleMedia}/>
  <VariantChoices state={state}/>
  {(canAdd||contact)&&<><div className="pm-buy-row">
   <div className="pm-quantity"><button type="button" aria-label="Diminuir quantidade" disabled={state.quantity<=1} onClick={()=>state.changeQuantity(-1)}><Minus size={15}/></button><input type="number" inputMode="numeric" aria-label="Quantidade" min={1} max={state.quantityInputMax} value={state.quantityInput} placeholder="1" onChange={e=>state.editQuantity(e.target.value)}/><button type="button" aria-label="Aumentar quantidade" disabled={state.quantity>=state.quantityLimit} onClick={()=>state.changeQuantity(1)}><Plus size={15}/></button></div>
   <p role="status" className="pm-stock" data-in-stock={state.stock>0}>{state.stock>0?"Disponível":"Esgotado"}</p>
  </div>
  {canAdd&&<button type="button" className="pm-sf-action pm-add-to-bag" disabled={!state.stock||!state.variant} onClick={add}><ShoppingBag size={20} aria-hidden="true"/><span>{catalog.theme.settings?.addLabel||"Adicionar à sacola"}</span><ArrowUpRight className="pm-purchase-arrow" size={18} aria-hidden="true"/></button>}
  {contact&&<a className={canAdd?"pm-sf-action pm-add-to-bag pm-contact-action":"pm-sf-action pm-add-to-bag"} href={contact} target="_blank" rel="noopener noreferrer"><span>Consultar produto</span><ArrowUpRight size={18} aria-hidden="true"/></a>}</>}
  {product.description&&<details className="pm-purchase-facts"><summary tabIndex={0}>Detalhes da peça</summary><p className="pm-purchase-description">{product.description}</p></details>}
 </div>;
}

export function Detail({onBack,portalStyle,...props}:PurchaseProps&{onBack:()=>void;portalStyle:CSSProperties}){
 const media=railMedia(props.product);
 const fallback=<section className="pm-direct-shell"><ProductImage src={media.front} alt={props.product.name} eager/><div><h1>{props.product.name}</h1><Price product={props.product} settings={props.pricing}/><p>{props.product.description}</p></div></section>;
 return <StandaloneGarmentDetail fallback={fallback} item={garment(props.product)} hanger={media.hangerIncluded?"none":"wood"} portalStyle={portalStyle} onClose={onBack} renderDetail={(_item,context)=><PurchasePanel key={props.product.id} {...props} context={context} fromRail={false}/>}/>;
}

