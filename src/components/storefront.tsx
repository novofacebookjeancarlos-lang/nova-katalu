import { AtelierStorefront } from "./atelier/storefront";
import { useState, type CSSProperties } from "react";
import { readableAccent, type Catalog, type Product } from "../lib/catalog";
import { money } from "../lib/brand";

export function Storefront({ catalog, productId, onAdd }: { catalog: Catalog; productId?: string; onAdd?: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const { theme } = catalog;
  const accent = readableAccent(theme.accent);
  const products = catalog.products.filter(p => productId ? p.id === productId : p.name.toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR").trim()));
  if (theme.layout === "atelier") return <AtelierStorefront catalog={catalog} productId={productId} onAdd={onAdd} />;
  return <section className="shop" data-layout={theme.layout} data-font={theme.font} style={{ "--shop-accent": accent.bg, "--shop-ink": accent.fg } as CSSProperties}>
    {theme.banner && <img className="shop-banner" src={theme.banner} alt="" />}
    <header className="shop-title">
      {theme.logo && <img className="logo" src={theme.logo} alt="" />}
      {theme.segment && <p>{theme.segment}</p>}
      <h1>{theme.name}</h1>
      {!productId && <label>Buscar produtos <input type="search" value={query} onChange={e => setQuery(e.target.value)} /></label>}
    </header>
    <div className="products">
      {products.map(product => <ProductCard key={product.id} product={product} href={!productId && onAdd ? `/loja/${catalog.slug}/produto/${product.id}` : undefined} onAdd={onAdd} />)}
    </div>
    {products.length === 0 && <p className="empty">Nenhum produto encontrado.</p>}
  </section>;
}

function ProductCard({ product, href, onAdd }: { product: Product; href?: string; onAdd?: (id: string) => void }) {
  const [choice, setChoice] = useState(product.variants[0]?.id ?? "");
  const variant = product.variants.find(v => v.id === choice);
  const photo = variant?.photo || product.photos[0];
  return <article className="product">
    {photo ? <img src={photo} alt={product.name} loading="lazy" /> : <div className="product-placeholder" aria-hidden="true" />}
    <div className="product-body">
      <h2>{href ? <a href={href}>{product.name}</a> : product.name}</h2>
      <p>{product.description}</p>
      {variant?.price_cents == null && product.sale_price_cents != null && <del>{money(product.price_cents)} </del>}
      <strong>{money(variant?.price_cents ?? product.sale_price_cents ?? product.price_cents)}</strong>
      {product.variants.length > 0 && <label>Variação <select value={choice} onChange={e => setChoice(e.target.value)}>
        {product.variants.map(v => <option value={v.id} key={v.id}>{v.label}{v.stock === 0 ? " — sem estoque" : ""}</option>)}
      </select></label>}
      {variant && <p>{Object.entries(variant.attributes ?? {}).map(([name, value]) => `${name}: ${value}`).join(" · ")} · {variant.stock} em estoque</p>}
      {onAdd && <button className="shop-action" disabled={!variant?.stock} onClick={() => onAdd(choice)}>{variant?.stock ? "Adicionar ao carrinho" : "Indisponível"}</button>}
    </div>
  </article>;
}
