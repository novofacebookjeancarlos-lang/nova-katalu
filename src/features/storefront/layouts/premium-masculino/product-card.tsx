import {useState} from "react";
import {Link} from "@tanstack/react-router";
import {RotateCw} from "lucide-react";
import type {Product} from "../../../../lib/catalog";
import type {StorefrontSettings} from "../../config/defaults";
import {productPhotoSources} from "../../../../lib/product-photo";
import {cardAvailability} from "./card-model";
import {railMedia} from "./rail-media";
import {ProductImage} from "./photo";
import {Price} from "./detail";
import {Reveal} from "./stillform/reveal";

export function ProductCard({product,slug,pricing,preview,demo,onOpen}:{product:Product;slug:string;pricing?:StorefrontSettings;preview?:boolean;demo?:boolean;onOpen:()=>void}){
 const media=railMedia(product);
 const [flipped,setFlipped]=useState(false);
 const showingBack=Boolean(media.back&&flipped);
 const {inStock,colors,sizes}=cardAvailability(product);
 const visual=<span className="pm-card-stage" data-face={showingBack?"back":"front"}>
  <span className="pm-card-face pm-card-front" aria-hidden={showingBack}>
   <ProductImage sources={media.angleMedia&&media.front?[media.front]:productPhotoSources(product)} alt=""/>
  </span>
  {media.back&&<span className="pm-card-face pm-card-back" aria-hidden={!showingBack}><ProductImage src={media.back} alt=""/></span>}
 </span>;
 return <Reveal as="article" className="pm-card" >
  <div className="pm-card-media">
   {preview?<button type="button" className="pm-card-photo" aria-label={product.name} onClick={onOpen}>{visual}</button>:<Link className="pm-card-photo" aria-label={product.name} to="/loja/$slug/produto/$product" params={{slug,product:product.id}} onClick={event=>{if(!event.defaultPrevented&&event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey){event.preventDefault();onOpen();}}}>{visual}</Link>}
   {media.back&&<button className="pm-card-turn" type="button" onClick={()=>setFlipped(v=>!v)} aria-label={(showingBack?"Ver frente de ":"Ver costas de ")+product.name}><RotateCw size={16} aria-hidden="true"/>{showingBack?"Ver frente":"Ver costas"}</button>}
  </div>
  <div className="pm-card-caption">
   {demo&&product.category&&<p className="pm-sf-label">{product.category}</p>}
   <button className="pm-product-name" type="button" onClick={onOpen}>{product.name}</button>
   <Price product={product} settings={pricing}/>
   {!inStock?<p className="pm-card-stock">Esgotado</p>:<div className="pm-card-availability">
    {colors.length>0&&<div className="pm-card-variant-row"><span className="pm-card-variant-label">Cores</span><div className="pm-card-color-list">{colors.map(({value,swatch})=><span key={value} className="pm-card-color">{swatch&&<span className="pm-card-swatch" style={{backgroundColor:swatch}} aria-hidden="true"/>}{value}</span>)}</div></div>}
    {sizes.length>0&&<div className="pm-card-variant-row"><span className="pm-card-variant-label">Tamanhos</span><div className="pm-card-size-list">{sizes.map(size=><span key={size} className="pm-card-size">{size}</span>)}</div></div>}
   </div>}
  </div>
 </Reveal>;
}
