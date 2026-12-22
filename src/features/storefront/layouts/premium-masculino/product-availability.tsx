import type {Product} from "../../../../lib/catalog";
import {cardAvailability} from "./card-model";

/** Informational axes only; buying remains in the canonical product detail. */
export function ProductAvailability({product}:{product:Product}){
 const {inStock,colors,sizes}=cardAvailability(product);
 if(!inStock)return <p className="pm-card-stock">Esgotado</p>;
 if(!colors.length&&!sizes.length)return null;
 return <div className="pm-card-availability">
  {colors.length>0&&<div className="pm-card-variant-row"><span className="pm-card-variant-label">Cores</span><div className="pm-card-color-list">{colors.map(({value,swatch})=><span key={value} className="pm-card-color">{swatch&&<span className="pm-card-swatch" style={{backgroundColor:swatch}} aria-hidden="true"/>}{value}</span>)}</div></div>}
  {sizes.length>0&&<div className="pm-card-variant-row"><span className="pm-card-variant-label">Tamanhos</span><div className="pm-card-size-list">{sizes.map(size=><span key={size} className="pm-card-size">{size}</span>)}</div></div>}
 </div>;
}
