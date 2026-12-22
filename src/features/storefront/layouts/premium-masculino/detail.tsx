import {useRouterState} from "@tanstack/react-router";
import {ArrowLeft,ShoppingBag} from "lucide-react";
import type {Catalog,Product} from "../../../../lib/catalog";
import {money} from "../../../../lib/brand";
import type {StorefrontProps} from "../../shared/contracts";
import type {StorefrontSettings} from "../../config/defaults";
import {useProductDetailState} from "../../shared/product-detail-state";
import {displayPriceFacts,variantUnitPrice} from "../../shared/display-price";
import {productInquiry} from "../../shared/contact";
import {ProductImage} from "./photo";
export function Price({product,settings,exact}:{product:Product;settings?:StorefrontSettings;exact?:number|null}){
 const p=displayPriceFacts(product,settings,exact);
 return p?<div className="pm-price">{p.promotion&&<del>{money(product.price_cents!)}</del>}<strong>{money(p.shown)}{p.pix>0?" no Pix":""}</strong>{p.pix>0&&<small>{money(p.amount)} no cartão</small>}{p.installments>1&&<small>Até {p.installments}x no cartão</small>}</div>:null;
}
export function Detail({catalog,product,pricing,phone,onAdd,onBack}:{catalog:Catalog;product:Product;pricing?:StorefrontSettings;phone?:string;onAdd?:StorefrontProps["onAdd"];onBack:()=>void}){
 const requested=useRouterState({select:s=>s.location.searchStr});
 const state=useProductDetailState(product,requested);
 const contact=productInquiry(phone,catalog.slug,product,state.variant,!!pricing,state.quantity);
 return <><button className="pm-back" onClick={onBack} type="button"><ArrowLeft size={18}/> Voltar à coleção</button><article className="pm-detail" data-store-detail>
 <div className="pm-gallery"><ProductImage src={state.active} sources={state.photos} alt={product.name} eager/>{state.photos.length>1&&<div className="pm-thumbs">{state.photos.map((src,i)=><button type="button" key={src} onClick={()=>state.setPhoto(src)} aria-pressed={state.active===src} aria-label={"Ver foto "+(i+1)}><ProductImage src={src} alt=""/></button>)}</div>}</div>
 <div className="pm-info"><span>{product.category}</span><h1>{product.name}</h1><Price product={product} settings={pricing} exact={variantUnitPrice(product,state.variant)}/>
 {state.groups?state.groups.map(group=><fieldset key={group.key}><legend>{group.key}</legend><div className="pm-options">{group.values.map(v=><button type="button" key={v.value} disabled={!v.nextId} aria-pressed={v.selected} onClick={()=>v.nextId&&state.selectVariant(v.nextId)}>{v.value}</button>)}</div></fieldset>):state.showOptions&&<fieldset><legend>Escolha a opção</legend><div className="pm-options">{product.variants.map(v=><button type="button" key={v.id} disabled={!v.stock} aria-pressed={state.id===v.id} onClick={()=>state.selectVariant(v.id)}>{v.label}</button>)}</div></fieldset>}
 <p role="status">{state.stock>0?"Em estoque":"Esgotado"}</p>
 {onAdd&&<><label>Quantidade <input type="number" min={1} max={state.quantityInputMax} placeholder="1" value={state.quantityInput} onChange={e=>state.editQuantity(e.target.value)}/></label><button className="pm-buy" type="button" disabled={!state.stock} onClick={()=>state.variant&&onAdd(state.variant.id,state.quantity)}><ShoppingBag size={20}/>{catalog.theme.settings?.addLabel||"Adicionar à sacola"}</button></>}
 {contact&&<a className="pm-buy" href={contact} target="_blank" rel="noopener noreferrer">Consultar produto</a>}
 {product.description&&<div className="pm-description"><h2>Sobre a peça</h2><p>{product.description}</p></div>}
 </div></article></>;
}
