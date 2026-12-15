import { Link } from "@tanstack/react-router";
import { ShoppingBag } from "lucide-react";
import type { Product } from "../../../../lib/catalog";
import { money } from "../../../../lib/brand";
import {originalProductPrice,discountFacts,pixAmount} from "../../shared/display-price";
import { productPhotoSources } from "../../../../lib/product-photo";
import { ProductImage } from "./media";
import type { AddProduct } from "../../shared/contracts";
import { BrandIcon } from "./brand-icon";
import { whatsappContact } from "../../shared/contact";
import type { StorefrontSettings } from "../../config/defaults";

export function ClassicProductCard({ product, slug, preview, open, onAdd, phone, pricing, onDemoBuy }: {
  product: Product; slug: string; preview?: boolean; open: () => void; onAdd?: AddProduct;
  phone?: string; pricing?: StorefrontSettings; onDemoBuy?: () => void;
}) {
  const params = { slug, product: product.id };
  const available = product.variants.some(variant => variant.stock > 0);
  const single = product.variants.length === 1 ? product.variants[0] : undefined;
  const amount=originalProductPrice(product);
  const discount=discountFacts(product.price_cents,amount,!!pricing&&pricing.showPromotion!==false,"round").percent;
  const contact = whatsappContact(phone, `Olá! Tenho interesse em ${product.name}.`);
  const cover = <><ProductImage sources={productPhotoSources(product)} alt={product.name}/>
    {!available ? <span className="virtual-stock">Esgotado</span> : discount > 0 && <span className="virtual-sale">{discount}% OFF</span>}</>;
  const label = pricing?.addLabel || "Adicionar";
  const photoLabel = `Ver ${product.name}${!available ? " Esgotado" : discount > 0 ? ` ${discount}% OFF` : ""}`;
  return <article className="virtual-product">
    {preview ? <button type="button" className="virtual-product-photo" onClick={open} aria-label={photoLabel}>{cover}</button>
      : <Link className="virtual-product-photo" to="/loja/$slug/produto/$product" params={params} aria-label={photoLabel}>{cover}</Link>}
    <div className="virtual-product-info">
      {product.category && <span className="classic-product-category">{product.category}</span>}
      {preview ? <button type="button" className="virtual-product-name" onClick={open}>{product.name}</button>
        : <Link className="virtual-product-name" to="/loja/$slug/produto/$product" params={params}>{product.name}</Link>}
      {pricing && amount != null && <div className="virtual-pricing">
        {discount > 0 && product.price_cents != null && <del>{money(product.price_cents)}</del>}
        <strong>{money(amount)}</strong>
        {!!pricing.pixPercent && <small>{money(pixAmount(amount,pricing.pixPercent))} no Pix</small>}
        {(pricing.installments ?? 1) > 1 && <small>Até {pricing.installments}x no cartão</small>}
      </div>}
      {available && (contact || onDemoBuy || onAdd) && <div className="virtual-product-cta">
        {contact && <a className="classic-buy" href={contact} target="_blank" rel="noopener noreferrer"><BrandIcon name="whatsapp" /> Comprar</a>}
        {onDemoBuy && <button className="classic-buy" type="button" onClick={onDemoBuy}><BrandIcon name="whatsapp" /> Comprar</button>}
        {onAdd && (single
          ? <button type="button" onClick={() => onAdd(single.id)} aria-label={`${label}: ${product.name}`}><ShoppingBag size={16} aria-hidden /> {label}</button>
          : preview ? <button type="button" onClick={open}><ShoppingBag size={16} aria-hidden /> {label}</button>
            : <Link to="/loja/$slug/produto/$product" params={params} aria-label={`Selecionar opções: ${product.name}`}><ShoppingBag size={16} aria-hidden /> {label}</Link>)}
      </div>}
    </div>
  </article>;
}
