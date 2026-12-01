import { Link } from "@tanstack/react-router";
import { AtelierStorefront } from "./atelier/storefront";
import { ArrowLeft, ArrowUpRight, ImageIcon, Search, ShoppingBag } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { readableAccent, type Catalog, type Product } from "../lib/catalog";
import { money } from "../lib/brand";
import "./storefront.css";

type Props = {
  catalog: Catalog;
  productId?: string;
  onAdd?: (id: string) => void;
  onOpenBag?: () => void;
  cartCount?: number;
  preview?: boolean;
};

export function Storefront(props: Props) {
  if (props.catalog.theme.layout === "atelier") return <AtelierStorefront {...props} />;
  return <CatalogStorefront {...props} />;
}

function CatalogStorefront({ catalog, productId, onAdd, onOpenBag, cartCount = 0, preview }: Props) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const { theme, products } = catalog;
  const accent = readableAccent(theme.accent);
  const home = { slug: catalog.slug };
  const selected = products.find(product => product.id === productId);
  const categories = [...new Set(products.flatMap(product => product.category ? [product.category] : []))];
  const needle = query.trim().toLocaleLowerCase("pt-BR");
  const results = products.filter(product => (!category || product.category === category) &&
    product.name.toLocaleLowerCase("pt-BR").includes(needle));

  return <section className="public-store" data-layout={theme.layout} data-font={theme.font}
    style={{ "--store-accent": accent.bg, "--store-ink": accent.fg } as CSSProperties}>
    <header className="public-store-top">
      <Link to="/loja/$slug" params={home} className="public-store-brand">{theme.logo && <img src={theme.logo} alt="" />}{theme.name}</Link>
      {onOpenBag && <button type="button" onClick={onOpenBag}><ShoppingBag size={18} aria-hidden="true" /> Sacola ({cartCount})</button>}
    </header>
    {productId ? <div className="public-store-body">
      <Link to="/loja/$slug" params={home} className="public-store-back"><ArrowLeft size={18} aria-hidden="true" /> Voltar à vitrine</Link>
      {selected ? <ProductDetail key={selected.id} product={selected} onAdd={onAdd} /> : <h1>Produto indisponível</h1>}
    </div> : <>
      <div className="public-store-hero" data-image={Boolean(theme.banner)}>
        <div>{theme.segment && <p>{theme.segment}</p>}<h1>{theme.name}</h1></div>
        {theme.banner && <img src={theme.banner} alt="" fetchPriority="high" />}
      </div>
      <div className="public-store-body">
        <div className="public-store-toolbar">
          <h2>Produtos</h2>
          <label><Search size={18} aria-hidden="true" /><span className="sr-only">Buscar produtos</span>
            <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar produtos" />
          </label>
        </div>
        {categories.length > 0 && <div className="public-store-categories" role="group" aria-label="Categorias">
          {["", ...categories].map(name => <button type="button" key={name} aria-pressed={category === name}
            onClick={() => setCategory(name)}>{name || "Todos"}</button>)}
        </div>}
        <div className="public-store-grid">{results.map(product => <article key={product.id}>
          <Photo src={product.photos[0]} />
          <div className="public-store-item">
            <h3>{preview ? product.name : <Link to="/loja/$slug/produto/$product" params={{ ...home, product: product.id }}>{product.name}
              <ArrowUpRight size={16} aria-hidden="true" /></Link>}</h3>
            <strong>{money(product.sale_price_cents ?? product.price_cents)}</strong>
          </div>
        </article>)}</div>
        {!results.length && <p role="status">Nenhum produto encontrado.</p>}
      </div>
    </>}
  </section>;
}

function Photo({ src, alt = "" }: { src?: string | null; alt?: string }) {
  return <div className="public-store-photo">{src ? <img src={src} alt={alt} /> : <ImageIcon aria-hidden="true" />}</div>;
}

function ProductDetail({ product, onAdd }: { product: Product; onAdd?: (id: string) => void }) {
  const [choice, setChoice] = useState(product.variants[0]?.id ?? "");
  const [photo, setPhoto] = useState<string>();
  const variant = product.variants.find(item => item.id === choice);
  return <article className="public-store-detail">
    <div>
      <Photo src={photo ?? variant?.photo ?? product.photos[0]} alt={product.name} />
      {product.photos.length > 1 && <div className="public-store-gallery" aria-label="Fotos do produto" role="group">
        {product.photos.map((image, index) => <button type="button" key={index} aria-label={`Ver foto ${index + 1}`}
          aria-pressed={(photo ?? variant?.photo ?? product.photos[0]) === image} onClick={() => setPhoto(image)}><img src={image} alt="" /></button>)}
      </div>}
    </div>
    <div>
      {product.category && <p>{product.category}</p>}
      <h1>{product.name}</h1>
      {variant?.price_cents == null && product.sale_price_cents != null && <del>{money(product.price_cents)} </del>}
      <strong>{money(variant?.price_cents ?? product.sale_price_cents ?? product.price_cents)}</strong>
      {product.description && <p>{product.description}</p>}
      {!!product.variants.length && <label>Variação<select value={choice} onChange={e => { setChoice(e.target.value); setPhoto(undefined); }}>
        {product.variants.map(item => <option value={item.id} key={item.id}>{item.label}{item.stock ? "" : " — sem estoque"}</option>)}
      </select></label>}
      {variant && <p>{[...Object.entries(variant.attributes ?? {}).map(([key, value]) => `${key}: ${value}`), `${variant.stock} em estoque`].join(" · ")}</p>}
      {onAdd && <button type="button" disabled={!variant?.stock} onClick={() => onAdd(choice)}>
        <ShoppingBag size={18} aria-hidden="true" /> {variant?.stock ? "Adicionar ao carrinho" : "Indisponível"}
      </button>}
    </div>
  </article>;
}
