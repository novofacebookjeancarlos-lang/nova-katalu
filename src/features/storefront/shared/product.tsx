import { Link } from "@tanstack/react-router";
import { ImageIcon, MessageCircle, ShoppingBag } from "lucide-react";
import { useState } from "react";
import { money } from "../../../lib/brand";
import type { Product } from "../../../lib/catalog";
import type { StorefrontSettings } from "../config/defaults";
import { whatsappContact } from "./contact";

export type AddProduct = (id: string, quantity?: number) => void;

export function ProductImage({ src, alt = "", eager }: { src?: string | null; alt?: string; eager?: boolean }) {
  return <div className="vs-media">{src ? <img src={src} alt={alt} loading={eager ? undefined : "lazy"} /> : <ImageIcon aria-hidden="true" />}</div>;
}

export function Price({ product, override, pricing }: { product: Product; override?: number | null; pricing?: StorefrontSettings }) {
  const amount = override ?? product.sale_price_cents ?? product.price_cents;
  if (!pricing || amount == null) return null;
  const percent = pricing.pixPercent ?? 0;
  const installments = pricing.installments ?? 1;
  return <span className="vs-price">
    {override == null && pricing.showPromotion !== false && product.sale_price_cents != null && product.price_cents != null && <del>{money(product.price_cents)}</del>}
    <strong>{money(amount)}</strong>
    {percent > 0 && <small className="vs-payment">{money(Math.round(amount * (100 - percent) / 100))} no Pix</small>}
    {installments > 1 && <small className="vs-payment">{installments}x de {money(Math.ceil(amount / installments))}</small>}
  </span>;
}

export function ProductTile({ product, slug, preview, onPreview, onAdd, phone, pricing, onDemoContact }: {
  product: Product; slug: string; preview?: boolean; onDemoContact?: () => void; onPreview?: () => void; pricing?: StorefrontSettings; onAdd?: AddProduct; phone?: string;
}) {
  const params = { slug, product: product.id };
  const available = product.variants.some(variant => variant.stock > 0);
  const single = product.variants.length === 1 ? product.variants[0] : undefined;
  const contact = whatsappContact(phone, `Olá! Tenho interesse em ${product.name}.`);
  return <article className="vs-tile">
    <div className="vs-tile-image">
      {preview ? <ProductImage src={product.photos[0]} /> : <Link to="/loja/$slug/produto/$product" params={params} className="vs-tile-image-link" aria-label={`Ver foto e detalhes de ${product.name}`}><ProductImage src={product.photos[0]} /></Link>}
      {!available ? <span className="vs-badge">Esgotado</span> : pricing && pricing.showPromotion !== false && product.sale_price_cents != null && <span className="vs-badge vs-badge-offer">Oferta</span>}
    </div>
    <div className="vs-tile-body">
      {product.category && <span className="vs-category">{product.category}</span>}
      <h3>{preview ? <button type="button" onClick={onPreview}>{product.name}</button> : <Link to="/loja/$slug/produto/$product" params={params}>{product.name}</Link>}</h3>
      <Price product={product} pricing={pricing} />
      {(onAdd || contact || onDemoContact) && <div className="vs-actions">
        {onAdd && available && (single ?
          <button type="button" className="vs-secondary vs-cart-action" aria-label={`Adicionar à sacola: ${product.name}`} onClick={() => onAdd(single.id)}><ShoppingBag size={16} aria-hidden="true" /> {pricing?.addLabel || "Adicionar"}</button> :
          preview ? <button className="vs-secondary" type="button" onClick={onPreview}>Selecionar opções</button> :
          <Link className="vs-secondary" to="/loja/$slug/produto/$product" params={params} aria-label={`Selecionar opções: ${product.name}`}>Selecionar opções</Link>)}
        {onDemoContact && <button type="button" className="vs-secondary vs-whatsapp-action" onClick={onDemoContact}><MessageCircle size={17} aria-hidden="true" /> WhatsApp</button>}
        {contact && <a className="vs-secondary vs-whatsapp-action" href={contact} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp: ${product.name}`}><MessageCircle size={17} aria-hidden="true" /> WhatsApp</a>}
      </div>}
    </div>
  </article>;
}

export function ProductDetail({ product, onAdd, phone, pricing, optionLabel }: { product: Product; optionLabel?: string; onAdd?: AddProduct; phone?: string; pricing?: StorefrontSettings }) {
  const [choice, setChoice] = useState(product.variants[0]?.id ?? "");
  const [photo, setPhoto] = useState<string>();
  const [quantity, setQuantity] = useState(1);
  const variant = product.variants.find(item => item.id === choice);
  const image = photo || variant?.photo || product.photos[0];
  const max = variant?.stock ?? 0;
  const variantLabel = variant?.label && variant.label !== "Padrão" ? ` (${variant.label})` : "";
  const contact = whatsappContact(phone, `Olá! Tenho interesse em ${product.name}${variantLabel}.`);

  return <article className="vs-detail">
    <div className="vs-gallery">
      <ProductImage src={image} alt={product.name} eager />
      {product.photos.length > 1 && <div className="vs-thumbs" role="group" aria-label="Fotos do produto">
        {product.photos.map((url, index) => <button key={index} type="button" aria-pressed={url === image}
          aria-label={`Ver foto ${index + 1}`} onClick={() => setPhoto(url)}><img src={url} alt="" /></button>)}
      </div>}
    </div>
    <div className="vs-detail-info">
      {product.category && <span className="vs-category">{product.category}</span>}
      <h1>{product.name}</h1>
      <Price product={product} override={variant?.price_cents} pricing={pricing} />
      {product.description && <p>{product.description}</p>}
      {product.variants.length > 0 && <label>{optionLabel ?? "Variação"}
        <select value={choice} onChange={event => { setChoice(event.target.value); setPhoto(undefined); setQuantity(1); }}>
          {product.variants.map(item => <option value={item.id} key={item.id}>{item.label}{item.stock ? "" : " — sem estoque"}</option>)}
        </select>
      </label>}
      {variant && <p className="vs-availability">{[...Object.entries(variant.attributes ?? {}).map(([key, value]) => `${key}: ${value}`), max ? `${max} em estoque` : "Esgotado"].join(" · ")}</p>}
      {onAdd && <div className="vs-actions">
        {max > 0 && <label>Quantidade
          <input type="number" min={1} max={max} value={quantity} onChange={event => setQuantity(Math.min(max, Math.max(1, Math.floor(event.target.valueAsNumber || 1))))} />
        </label>}
        <button className="vs-primary" disabled={!max} type="button" onClick={() => onAdd(choice, quantity)}>
          <ShoppingBag size={18} aria-hidden="true" /> {max ? "Adicionar ao carrinho" : "Indisponível"}
        </button>
      </div>}
      {contact && <a className="vs-secondary" href={contact} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} aria-hidden="true" /> Enviar produto pelo WhatsApp</a>}
    </div>
  </article>;
}
