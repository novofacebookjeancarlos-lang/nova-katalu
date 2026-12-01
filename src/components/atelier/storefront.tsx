import { Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Image, MessageCircle, Search, ShoppingBag, X } from "lucide-react";
import { money } from "../../lib/brand";
import type { Catalog, Product } from "../../lib/catalog";
import "./atelier.css";

type Props = { catalog: Catalog; productId?: string; onAdd?: (id: string, quantity?: number) => void; cartCount?: number; onOpenBag?: () => void };
const hasStock = (product: Product) => product.variants.some(variant => variant.stock > 0);

export function AtelierStorefront({ catalog, productId, onAdd, cartCount = 0, onOpenBag }: Props) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const { theme, products, slug } = catalog;
  const home = `/loja/${slug}`;
  const product = products.find(item => item.id === productId);
  const categories = [...new Set(products.flatMap(item => item.category ? [item.category] : []))];
  const filtered = products.filter(item => (!category || item.category === category) &&
    item.name.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR")));
  const demo = catalog.id === "demo";

  return <div className="atelier-store">
    {demo && <div className="atelier-strip">Demonstração · coleção Ateliê Forma</div>}
    <header className="atelier-header">
      <a className="atelier-brand" href={home}>{theme.logo ? <img src={theme.logo} alt={theme.name} /> : theme.name}</a>
      <nav aria-label="Categorias da loja">
        <a href={home}>Início</a>{!productId && categories.slice(0, 5).map(name =>
          <button key={name} type="button" aria-pressed={!productId && category === name} onClick={() => {
            setCategory(name); document.getElementById("atelier-products")?.scrollIntoView();
          }}>{name}</button>)}
      </nav>
      {onOpenBag && <button className="atelier-bag" type="button" onClick={onOpenBag}><ShoppingBag size={19} aria-hidden="true" /> Sacola <span>{cartCount}</span></button>}
    </header>
    {productId ? product ? <ProductDetail key={product.id} product={product} home={home} onAdd={onAdd} demo={demo} /> :
      <section className="atelier-inner"><h1>Produto indisponível</h1><a href={home}>Voltar ao catálogo</a></section> : <>
      <section className="atelier-inner">
        {theme.banner ? <div className="atelier-hero">
          <img src={theme.banner} alt="" fetchPriority="high" />
          <div>{theme.segment && <small>{theme.segment}</small>}<h1>{demo ? "Menos excesso. Mais você." : theme.name}</h1>
            {demo && <p>Peças essenciais para vestir bem, todos os dias.</p>}
            <a className="atelier-primary" href="#atelier-products">Ver coleção <ArrowRight size={15} aria-hidden="true" /></a>
          </div>
        </div> : <h1>{theme.name}</h1>}
        {categories.length > 0 && <nav className="atelier-categories" aria-label="Filtrar por categoria">
          <button type="button" aria-pressed={!category} onClick={() => setCategory("")}><span><ShoppingBag size={22} aria-hidden="true" /></span>Todos</button>
          {categories.map(name => {
            const cover = products.find(item => item.category === name && item.photos[0])?.photos[0];
            return <button key={name} type="button" aria-pressed={category === name} onClick={() => setCategory(name)}>
              <span>{cover ? <img src={cover} alt="" loading="lazy" /> : <Image size={22} aria-hidden="true" />}</span>{name}
            </button>;
          })}
        </nav>}
        <div className="atelier-section-head" id="atelier-products">
          <h2>{category || "Destaques"}</h2>
          <label className="atelier-search"><Search size={16} aria-hidden="true" />
            <input type="search" aria-label="Buscar produtos" placeholder="Buscar produtos" value={query} onChange={event => setQuery(event.target.value)} />
          </label>
        </div>
        <ProductGrid products={filtered} slug={slug} demo={demo} onAdd={onAdd} phone={theme.whatsapp} />
        {!filtered.length && <p>Nenhum produto encontrado.</p>}
      </section>
    </>}
    {product && <section className="atelier-inner atelier-related">
      <h2>Você também pode gostar</h2><ProductGrid products={products.filter(item => item.id !== product.id).slice(0, 4)} slug={slug} demo={demo} onAdd={onAdd} phone={theme.whatsapp} />
    </section>}
    <footer className="atelier-footer"><strong>{theme.name}</strong><a href={home}>Catálogo</a>
      {theme.whatsapp && /^\d{10,15}$/.test(theme.whatsapp.replace(/\D/g, "")) && <a href={`https://wa.me/${theme.whatsapp.replace(/\D/g, "")}`}>Contato</a>}
    </footer>
  </div>;
}

function shareProduct(event: React.MouseEvent<HTMLAnchorElement>, slug: string, product: Product, phone?: string) {
  const url = new URL(`/loja/${slug}/produto/${product.id}`, window.location.origin);
  const number = phone?.replace(/\D/g, "") ?? "";
  const recipient = /^\d{10,15}$/.test(number) ? number : "";
  const message = recipient ? `Olá! Tenho interesse em ${product.name}. ${url.href}` : `${product.name} · ${url.href}`;
  event.currentTarget.href = `https://wa.me/${recipient}?text=${encodeURIComponent(message)}`;
}

function ProductGrid({ products, slug, demo, onAdd, phone }: { products: Product[]; slug: string; demo: boolean; onAdd?: Props["onAdd"]; phone?: string }) {
  const picker = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState<Product>();
  const [choice, setChoice] = useState("");
  function quickAdd(product: Product) {
    if (!onAdd) return;
    if (product.variants.length === 1 && product.variants[0].stock > 0) {
      onAdd(product.variants[0].id);
      return;
    }
    setPending(product);
    setChoice("");
    picker.current?.showModal();
  }

  return <><div className="atelier-grid">{products.map(product => <article className="atelier-card" key={product.id}>
    <Link to="/loja/$slug/produto/$product" params={{ slug, product: product.id }}>
      <div className="atelier-card-media">
        {product.photos[0] && <img src={product.photos[0]} alt="" loading="lazy" />}
        {!hasStock(product) ? <span>Esgotado</span> : product.sale_price_cents != null && product.price_cents > 0 &&
          <span>−{Math.round((1 - product.sale_price_cents / product.price_cents) * 100)}%</span>}
      </div>
      {product.category && <small>{product.category}</small>}
      <h3>{product.name}</h3>
    </Link>
    <Price product={product} demo={demo} />
    {onAdd && <div className="atelier-card-actions">
      <button className="atelier-primary" type="button" disabled={!hasStock(product)} onClick={() => quickAdd(product)}>
        <ShoppingBag size={16} aria-hidden="true" /> {hasStock(product) ? "Adicionar à sacola" : "Esgotado"}
      </button>
      <a href={`https://wa.me/?text=${encodeURIComponent(product.name)}`} target="_blank" rel="noopener noreferrer"
        aria-label={`Enviar ${product.name} pelo WhatsApp`} title="WhatsApp" onClick={event => shareProduct(event, slug, product, phone)}>
        <MessageCircle size={19} aria-hidden="true" />
      </a>
    </div>}
  </article>)}</div>
  <dialog ref={picker} className="atelier-quick-add" aria-label="Escolher variação" onClick={event => {
    if (event.target === event.currentTarget) picker.current?.close();
  }}>
    {pending && <div className="atelier-quick-content">
      <header><h2>Escolher variação</h2><button type="button" aria-label="Fechar" onClick={() => picker.current?.close()}><X size={20} /></button></header>
      <div className="atelier-quick-product">
        {pending.photos[0] && <img src={pending.photos[0]} alt="" />}
        <div><strong>{pending.name}</strong><Price product={pending} override={pending.variants.find(item => item.id === choice)?.price_cents} demo={false} /></div>
      </div>
      <fieldset className="atelier-choices"><legend>Opções disponíveis</legend>
        {pending.variants.map(item => <button key={item.id} type="button" disabled={!item.stock} aria-pressed={choice === item.id}
          onClick={() => setChoice(item.id)}>{item.label}</button>)}
      </fieldset>
      <button type="button" className="atelier-primary atelier-quick-confirm" disabled={!choice} onClick={() => {
        const item = pending.variants.find(variant => variant.id === choice && variant.stock > 0);
        if (!item) return;
        picker.current?.close();
        onAdd?.(item.id);
      }}><ShoppingBag size={16} aria-hidden="true" /> Adicionar à sacola</button>
    </div>}
  </dialog></>;
}

function Price({ product, override, demo }: { product: Product; override?: number | null; demo: boolean }) {
  const price = override ?? product.sale_price_cents ?? product.price_cents;
  return <div className="atelier-prices">
    {override == null && product.sale_price_cents != null && <del>{money(product.price_cents)}</del>} <strong>{money(price)}</strong>
    {demo && <><small>3x de {money(Math.round(price / 3))} sem juros</small><small>{money(Math.round(price * .95))} no Pix</small></>}
  </div>;
}

function ProductDetail({ product, home, onAdd, demo }: { product: Product; home: string; onAdd?: Props["onAdd"]; demo: boolean }) {
  const [chosen, setChosen] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [photo, setPhoto] = useState("");
  const variant = product.variants.find(item => item.id === chosen) ?? (product.variants.length === 1 ? product.variants[0] : undefined);
  const main = photo || variant?.photo || product.photos[0];
  const stock = variant?.stock ?? 0;

  return <section className="atelier-inner">
    <a className="atelier-back" href={home}><ArrowLeft size={15} aria-hidden="true" /> Voltar ao catálogo</a>
    <div className="atelier-detail">
      <div className="atelier-gallery">
        <div className="atelier-thumbs">{product.photos.map((url, index) => <button key={url} type="button" aria-pressed={url === main}
          aria-label={`Ver foto ${index + 1}`} onClick={() => setPhoto(url)}><img src={url} alt="" /></button>)}</div>
        <div className="atelier-main-photo">{main && <img src={main} alt={product.name} fetchPriority="high" />}</div>
      </div>
      <div className="atelier-detail-info">
        {product.category && <small>{product.category}</small>}
        <h1>{product.name}</h1><Price product={product} override={variant?.price_cents} demo={demo} />
        {product.variants.length > 1 && <fieldset className="atelier-choices"><legend>Selecione uma opção</legend>
          {product.variants.map(item => <button key={item.id} type="button" aria-pressed={item.id === variant?.id} disabled={!item.stock}
            onClick={() => { setChosen(item.id); setQuantity(1); setPhoto(""); }}>{item.label}</button>)}
        </fieldset>}
        {onAdd && <div className="atelier-buy">
          <label>Quantidade <input type="number" min={1} max={Math.max(1, stock)} value={quantity}
            onChange={event => setQuantity(Math.min(Math.max(1, Math.floor(event.target.valueAsNumber || 1)), Math.max(1, stock)))} /></label>
          <button className="atelier-primary" type="button" disabled={!stock} onClick={() => variant && onAdd(variant.id, quantity)}>
            <ShoppingBag size={18} aria-hidden="true" /> {hasStock(product) ? "Adicionar à sacola" : "Esgotado"}
          </button>
        </div>}
      </div>
    </div>
    {product.description && <section className="atelier-description"><h2>Descrição do produto</h2><p>{product.description}</p></section>}
  </section>;
}
