import { BrandLink } from "../../components/brand-link";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Search, ShoppingBag } from "lucide-react";
import { Suspense, useState, type CSSProperties } from "react";
import { brand } from "../../lib/brand";
import { readableAccent, type Catalog } from "../../lib/catalog";
import { typePair } from "./config/identity";
import { resolveStorefront } from "./config/resolve";
import type { DetailSlots } from "./layouts/types";
import { storefrontLayouts } from "./layouts/registry";
import { whatsappContact } from "./shared/contact";
import { ProductDetail, ProductTile, type AddProduct } from "./shared/product";
import "./shared/store.css";
import "./shared/type.css";
import { SupplementStorefront } from "./layouts/fitness/retail";

type Props = {
  catalog: Catalog;
  productId?: string;
  onAdd?: AddProduct;
  onOpenBag?: () => void;
  cartCount?: number;
  preview?: boolean;
};

export function Storefront(props: Props) {
  return props.catalog.theme.layoutId === "fitness" ? <SupplementStorefront key={props.catalog.slug} {...props} /> : <SharedStorefront {...props} />;
}

function SharedStorefront({ catalog, productId, onAdd, onOpenBag, cartCount = 0, preview }: Props) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [size, setSize] = useState("");
  const [notice, setNotice] = useState("");
  const [previewProduct, setPreviewProduct] = useState<string>();
  const { theme, slug } = catalog;
  const model = resolveStorefront(catalog, query, category);
  const sizes = model.layoutId === "sneakers" ? [...new Set(model.results.flatMap(product => product.variants.map(variant => variant.label)))].filter(label => /^\d{2}$/.test(label)).sort() : [];
  const results = sizes.includes(size) ? model.results.filter(product => product.variants.some(variant => variant.label === size && variant.stock > 0)) : model.results;
  const Layout = storefrontLayouts[model.layoutId];
  const accent = readableAccent(theme.accent);
  const fonts = typePair(theme.font);
  const demo = catalog.id === "demo" && !preview;
  const { settings } = model;
  const optionLabel = { geral: "Variação", colecoes: "Tamanho e cor", fitness: "Sabor ou formato", sneakers: "Numeração", rituais: "Volume ou tonalidade" }[model.layoutId];
  const currentId = preview ? previewProduct : productId;
  const selected = model.products.find(product => product.id === currentId);
  const phone = model.purchase.showWhatsappButton && !preview ? theme.whatsapp : undefined;
  const add = model.purchase.showAddButton ? onAdd : undefined;
  const pricing = model.purchase.showPrice ? settings ?? {} : undefined;
  // Payment discounts must be enforced in the server checkout before displaying them.
  const fitnessPricing = model.layoutId === "fitness" && catalog.sales_mode === "storefront"
    ? (pricing ? { ...pricing, pixPercent: undefined } : undefined) : pricing;
  const contact = !preview ? whatsappContact(theme.whatsapp) : undefined;
  const search = settings?.showSearch !== false && <label className="vs-search"><span className="sr-only">Buscar produtos</span>
    <div><Search size={18} aria-hidden="true" /><input type="search" value={query}
      onChange={event => setQuery(event.target.value)} placeholder="O que você procura?" /></div></label>;

  const header = <>
    {settings?.announcement && <p className="vs-announcement">{settings.announcement}</p>}
    <header className="vs-top">
      {preview ? <strong className="vs-brand">{theme.name}</strong> : <Link to="/loja/$slug" params={{ slug }} className="vs-brand">
        {theme.logo && <img src={theme.logo} alt="" />}{theme.name}
      </Link>}
      {!currentId && search}
      {model.purchase.showBag && onOpenBag && <button type="button" className="vs-secondary" onClick={onOpenBag}>
        <ShoppingBag size={18} aria-hidden="true" /> Sacola ({cartCount})
      </button>}
    </header>
  </>;
  const categories = settings?.showCategories !== false && model.categories.length > 0 &&
    <div className="vs-navigation"><div className="vs-filters">{["", ...model.categories].map(name => <button type="button" className="vs-secondary"
      aria-pressed={category === name} key={name} onClick={() => setCategory(name)}>{name || "Todos"}</button>)}</div>
    {sizes.length > 0 && <label className="vs-size-filter">Filtrar numeração<select value={sizes.includes(size) ? size : ""}
      onChange={event => setSize(event.target.value)}><option value="">Todas</option>
      {sizes.map(value => <option value={value} key={value}>{value}</option>)}</select></label>}
    </div>;
  const browsing = Boolean(query || category);
  const campaign = browsing ? undefined : {
    title: theme.headline || theme.name || "Minha loja",
    subtitle: theme.segment,
    image: theme.banner && <img src={theme.banner} alt="" fetchPriority="high" width="760" height="300" />,
    action: <a className="vs-primary" href="#produtos" onClick={() => {
      if (model.sectionOrder && !model.sectionOrder.includes("products")) setQuery(" ");
    }}>Ver produtos <ArrowRight size={16} aria-hidden="true" /></a>,
  };
  const shortcuts = settings?.showCategories !== false && !browsing && model.categories.length > 0 &&
    <div className="vs-shortcuts">{model.categories.map(name => {
      const photo = model.products.find(item => item.category === name && item.photos.length)?.photos[0];
      return <button type="button" key={name} aria-label={`Ver categoria ${name}`} onClick={() => setCategory(name)}>
        {photo && <img src={photo} alt="" width="88" height="88" loading="lazy" />}<span>{name}</span>
      </button>;
    })}</div>;
  const tile = (product: Catalog["products"][number]) => <ProductTile key={product.id} product={product} slug={slug}
    preview={preview} onPreview={preview ? () => setPreviewProduct(product.id) : undefined} phone={phone} onAdd={add} fitness={model.layoutId === "fitness"} pricing={fitnessPricing}
    onDemoContact={demo && model.purchase.showWhatsappButton ? () => setNotice(`Demonstração do WhatsApp para ${product.name}.`) : undefined} />;
  const listing = <section className="vs-wrap vs-discovery" id="produtos">
    <div className="vs-discovery-head"><h2>{category || "Produtos"}</h2><span className="vs-store-intro" role="status">{results.length} produtos</span></div>
    {results.length > 0 ? <div className="vs-products">{results.map(tile)}</div>
      : <p className="vs-empty" role="status">{query || category ? "Nenhum produto corresponde à busca." : "Nenhum produto publicado."}</p>}
  </section>;
  const related = selected && model.products.filter(product => product.id !== selected.id && product.category === selected.category).slice(0, 4);
  const product = (compose: (slots: DetailSlots) => React.ReactNode) => currentId ? <div className="vs-wrap">
    {preview ? <button type="button" className="vs-back" onClick={() => setPreviewProduct(undefined)}>Voltar à vitrine</button>
      : <Link to="/loja/$slug" params={{ slug }} className="vs-back"><ArrowLeft size={18} aria-hidden="true" /> Voltar à vitrine</Link>}
    {selected ? <ProductDetail key={selected.id} compose={compose} product={selected} phone={phone} onAdd={add} fitness={model.layoutId === "fitness"} pricing={fitnessPricing} optionLabel={optionLabel} /> : <h1>Produto indisponível</h1>}
    {model.showRelated && !!related?.length && <section className="vs-related"><h2>Você também pode gostar</h2><div className="vs-products">{related.map(tile)}</div></section>}
  </div> : null;
  const footer = <footer className="vs-footer"><strong>{theme.name}</strong>
    {contact && <a href={contact} target="_blank" rel="noopener noreferrer">Contato da loja</a>}
    {!preview && <BrandLink href={brand.website} className="katalu-store-credit" />}
  </footer>;
  return <section className={theme.buttonStyle === "outline" ? "vs-store vs-outline" : "vs-store"} style={{ "--vs-accent": accent.bg, "--vs-ink": accent.fg, "--vs-columns": model.columns, "--vs-card-radius": theme.radius === "sm" ? ".35rem" : theme.radius === "lg" ? "1.3rem" : undefined, "--vs-heading": fonts.heading, "--vs-body": fonts.body } as CSSProperties}>
    {notice && <div className="vs-announcement" role="status">{notice} <button type="button" onClick={() => setNotice("")}>Fechar</button></div>}
    <Suspense fallback={<p className="vs-wrap" role="status">Carregando vitrine…</p>}>
      <Layout sectionOrder={browsing && model.sectionOrder && !model.sectionOrder.includes("products") ? ["categories", "products"] : model.sectionOrder} header={header} categories={categories} shortcuts={shortcuts} campaign={campaign} listing={listing} product={product} footer={footer} />
    </Suspense>
  </section>;
}
