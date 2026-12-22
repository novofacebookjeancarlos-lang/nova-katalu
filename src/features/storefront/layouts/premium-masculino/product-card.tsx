import {useState} from "react";
import {Link} from "@tanstack/react-router";
import {ArrowUpRight,RotateCw} from "lucide-react";
import type {Product} from "../../../../lib/catalog";
import type {StorefrontSettings} from "../../config/defaults";
import {productPhotoSources} from "../../../../lib/product-photo";
import {ProductAvailability} from "./product-availability";
import {railMedia} from "./rail-media";
import {ProductImage} from "./photo";
import {Price} from "./detail";
import {Reveal} from "./stillform/reveal";

export function ProductCard({product,slug,pricing,preview,onOpen}:{product:Product;slug:string;pricing?:StorefrontSettings;preview?:boolean;demo?:boolean;onOpen:()=>void}){
 const media=railMedia(product);
 const [flipped,setFlipped]=useState(false);
 const showingBack=Boolean(media.back&&flipped);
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
   {product.category&&<p className="pm-card-category">{product.category}</p>}
   <button className="pm-product-name" type="button" onClick={onOpen}>{product.name}</button>
   <Price product={product} settings={pricing}/>
   <ProductAvailability product={product}/>
   <button className="pm-card-view" type="button" aria-label={"Ver detalhes de "+product.name} onClick={onOpen}>Ver detalhes<ArrowUpRight size={16} aria-hidden="true"/></button>
  </div>
 </Reveal>;
}
