import { PreviewImage } from "../../../features/security-foundation/private-preview";
import { MultiVariantPicker } from "./multi-variant-picker";
import type { AddVariants } from "./multi-variant";
import { ProductPhotoContent, ProductThumbnail } from "../../../ui/vitrina/product-thumbnail";
import { productPhoto,productPhotoSources } from "../../../lib/product-photo";
import { BrandIcon } from "./store-footer";
import { Link } from "@tanstack/react-router";
import { ImageIcon, Minus, Plus, ShoppingBag } from "lucide-react";
import { useState } from "react";
import { money } from "../../../lib/brand";
import type { Product } from "../../../lib/catalog";
import type { StorefrontSettings } from "../config/defaults";
import type { DetailSlots } from "../layouts/types";
import { whatsappContact } from "./contact";

export type AddProduct = (id: string, quantity?: number) => void;

export function ProductImage({ src, sources, alt = "", eager }: { src?: string | null; sources?:readonly string[]; alt?: string; eager?: boolean }) {
  return <div className="vs-media"><ProductPhotoContent src={src} sources={sources} alt={alt} eager={eager} /></div>;
}

export function Price({ product, override, pricing, installmentLimit }: { product: Product; override?: number | null; pricing?: StorefrontSettings; installmentLimit?: boolean }) {
  const amount = override ?? product.sale_price_cents ?? product.price_cents;
  if (!pricing || amount == null) return null;
  const percent = pricing.pixPercent ?? 0;
  const installments = pricing.installments ?? 1;
  return <span className="vs-price">
    {override == null && pricing.showPromotion !== false && product.sale_price_cents != null && product.price_cents != null && <del>{money(product.price_cents)}</del>}
    <strong>{money(amount)}</strong>
    {percent > 0 && <small className="vs-payment">{money(Math.round(amount * (100 - percent) / 100))} no Pix</small>}
    {installments > 1 && <small className="vs-payment">{installmentLimit ? `Até ${installments}x no cartão` : `${installments}x de ${money(Math.ceil(amount / installments))}`}</small>}
  </span>;
}

export function ProductTile({ product, slug, preview, onPreview, onAdd, phone, pricing, onDemoContact, fitness }: {
  product: Product; slug: string; fitness?: boolean; preview?: boolean; onDemoContact?: () => void; onPreview?: () => void; pricing?: StorefrontSettings; onAdd?: AddProduct; phone?: string;
}) {
  const params = { slug, product: product.id };
  const available = product.variants.some(variant => variant.stock > 0);
  const single = product.variants.length === 1 ? product.variants[0] : undefined;
  const discount = fitness && pricing?.showPromotion !== false && product.price_cents && product.sale_price_cents != null
    ? Math.floor(100 * (product.price_cents - product.sale_price_cents) / product.price_cents) : 0;
  const contact = whatsappContact(phone, `Olá! Tenho interesse em ${product.name}.`);
  return <article className="vs-tile">
    <div className="vs-tile-image">
      {preview ? <ProductImage sources={productPhotoSources(product)} alt={product.name}/> : <Link to="/loja/$slug/produto/$product" params={params} className="vs-tile-image-link" aria-label={`Ver foto e detalhes de ${product.name}`}><ProductImage sources={productPhotoSources(product)} alt={product.name}/></Link>}
      {!available ? <span className="vs-badge">Esgotado</span> : pricing && pricing.showPromotion !== false && product.sale_price_cents != null && <span className="vs-badge vs-badge-offer">{discount > 0 ? `−${discount}%` : "Oferta"}</span>}
    </div>
    {fitness && product.category && <span className="vs-fitness-card-category">{product.category}</span>}
    <div className="vs-tile-body">
      {!fitness && product.category && <span className="vs-category">{product.category}</span>}
      <h3>{preview ? <button className="vs-tile-title" type="button" onClick={onPreview}>{product.name}</button> : <Link to="/loja/$slug/produto/$product" params={params}>{product.name}</Link>}</h3>
      <Price product={product} pricing={pricing} installmentLimit={fitness} />
      {(onAdd || contact || onDemoContact) && <div className="vs-actions">
        {onAdd && available && (single ?
          <button type="button" className="vs-secondary vs-cart-action" aria-label={`Adicionar à sacola: ${product.name}`} onClick={() => onAdd(single.id)}><ShoppingBag size={16} aria-hidden="true" /> {pricing?.addLabel || (fitness ? "Comprar" : "Adicionar")}</button> :
          preview ? <button className="vs-secondary vs-option-action" type="button" onClick={onPreview}>{fitness ? "Escolher opções" : "Selecionar opções"}</button> :
          <Link className="vs-secondary vs-option-action" to="/loja/$slug/produto/$product" params={params} aria-label={`Selecionar opções: ${product.name}`}>{fitness ? "Escolher opções" : "Selecionar opções"}</Link>)}
        {onDemoContact && <button type="button" className="vs-secondary vs-whatsapp-action" onClick={onDemoContact}><BrandIcon name="whatsapp"/> WhatsApp</button>}
        {contact && <a className="vs-secondary vs-whatsapp-action" href={contact} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp: ${product.name}`}><BrandIcon name="whatsapp"/> WhatsApp</a>}
      </div>}
    </div>
  </article>;
}

export function ProductDetail({ product, onAdd, onAddMany, phone, pricing, optionLabel, compose, fitness }: {
  product: Product; fitness?: boolean; optionLabel?: string; onAdd?: AddProduct; onAddMany?:AddVariants; phone?: string; pricing?: StorefrontSettings;
  compose: (slots: DetailSlots) => React.ReactNode;
}) {
  const [choice, setChoice] = useState(() => (product.variants.find(item => item.stock > 0) ?? product.variants[0])?.id ?? "");
  const [photo, setPhoto] = useState<string>();
  const [quantityInput, setQuantityInput] = useState("");
  const variant = product.variants.find(item => item.id === choice);
  const image = photo || productPhoto(product, variant);
  const photos = [...new Set([...product.photos, ...product.variants.flatMap(item => item.photo ? [item.photo] : [])])];
  const max = variant?.stock ?? 0;
  const quantity = Math.min(max || 1, Math.max(1, Math.floor(Number(quantityInput) || 1)));
  const variantLabel = variant?.label && variant.label !== "Padrão" ? ` (${variant.label})` : "";
  const contact = whatsappContact(phone, `Olá! Tenho interesse em ${product.name}${variantLabel}.`);

  const gallery = <div className="vs-gallery">
    <ProductImage src={image} sources={photos} alt={product.name} eager />
    {photos.length > 1 && <div className="vs-thumbs" role="group" aria-label="Fotos do produto">
      {photos.map((url, index) => <button key={url} type="button" aria-pressed={url === image}
        aria-label={`Ver foto ${index + 1}`} onClick={() => setPhoto(url)}><PreviewImage src={url} alt="" /></button>)}
    </div>}
  </div>;
  const heading = <header className="vs-product-heading">
    {product.category && <span className="vs-category">{product.category}</span>}
    <h1>{product.name}</h1>
  </header>;
  const description = product.description && <section className="vs-description">
    <h2>Sobre o produto</h2><p>{product.description}</p>
  </section>;
  const specs = variant?.attributes && Object.keys(variant.attributes).length > 0 &&
    <dl className="vs-specs">{Object.entries(variant.attributes).map(([name, value]) =>
      <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;

  const purchase = <div className="vs-detail-info">
    <Price product={product} override={variant?.price_cents} pricing={pricing} installmentLimit={fitness} />
    {(product.variants.length > 1 || (variant && variant.label !== "Padrão")) && <fieldset className="vs-variant-grid">
      <legend>{optionLabel ?? "Variação"}</legend>
      {product.variants.map(item => <label key={item.id} title={item.stock ? undefined : "Sem estoque"}>
        <input type="radio" name={`variant-${product.id}`} checked={choice === item.id} disabled={!item.stock}
          onChange={() => { setChoice(item.id); setPhoto(undefined); setQuantityInput(""); }} /><span>{item.photo && <ProductThumbnail src={productPhoto(product,item)} size={28} />} {item.label}</span>
      </label>)}
    </fieldset>}
    {variant && <p className="vs-availability" role="status">{max ? "Em estoque" : "Esgotado"}</p>}
    {onAdd && <div className="vs-buy-actions">
      {max > 0 && (fitness ? <div className="vs-fitness-quantity">
        <button className="vs-secondary" type="button" aria-label="Diminuir quantidade" disabled={quantity <= 1}
          onClick={() => setQuantityInput(String(Math.max(1, quantity - 1)))}><Minus size={16} aria-hidden="true" /></button>
        <label>Quantidade
          <input type="number" min={1} max={max} placeholder="1" value={quantityInput} onChange={event => setQuantityInput(event.target.value)}
          onBlur={() => { if (quantityInput !== "") setQuantityInput(String(quantity)); }} />
        </label>
        <button className="vs-secondary" type="button" aria-label="Aumentar quantidade" disabled={quantity >= max}
          onClick={() => setQuantityInput(String(Math.min(max, quantity + 1)))}><Plus size={16} aria-hidden="true" /></button>
      </div> : <label>Quantidade
        <input type="number" min={1} max={max} placeholder="1" value={quantityInput} onChange={event => setQuantityInput(event.target.value)}
          onBlur={() => { if (quantityInput !== "") setQuantityInput(String(quantity)); }} />
      </label>)}
      <button className="vs-primary" disabled={!max} type="button" onClick={() => onAdd(choice, quantity)}>
        <ShoppingBag size={18} aria-hidden="true" /> {max ? "Adicionar ao carrinho" : "Indisponível"}
      </button>
    </div>}
    <MultiVariantPicker product={product} onAddMany={onAddMany} showPrice={!!pricing}/>
    {contact && <a className="vs-secondary vs-whatsapp-action" href={contact} target="_blank" rel="noopener noreferrer"><BrandIcon name="whatsapp"/> Falar com a loja</a>}
  </div>;
  return <article className="vs-detail">{compose({ gallery, heading, purchase, description, specs })}</article>;
}
