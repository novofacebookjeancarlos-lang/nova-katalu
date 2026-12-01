import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, CircleHelp, Info, MessageCircle, Search, ShoppingBag } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { readableAccent, type Catalog } from "../../lib/catalog";
import { whatsappContact } from "./contact";
import { ProductDetail, ProductTile, type AddProduct } from "./product";
import "./storefront.css";

type Props = {
  catalog: Catalog; productId?: string; onAdd?: AddProduct;
  onOpenBag?: () => void; cartCount?: number; preview?: boolean;
};

export function Storefront({ catalog, productId, onAdd, onOpenBag, cartCount = 0, preview }: Props) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const { theme, slug, products } = catalog;
  const accent = readableAccent(theme.accent);
  const isStorefront = catalog.sales_mode === "storefront";
  const contact = preview ? undefined : whatsappContact(theme.whatsapp);
  const productPhone = !preview ? theme.whatsapp : undefined;
  const selected = products.find(product => product.id === productId);
  const categories = [...new Set(products.flatMap(product => product.category ? [product.category] : []))];
  const needle = query.trim().toLocaleLowerCase("pt-BR");
  const results = products.filter(product => (!category || product.category === category)
    && `${product.name} ${product.category ?? ""}`.toLocaleLowerCase("pt-BR").includes(needle));

  function filters() {
    return <>
      <label className="vs-search"><span>Buscar produtos</span><div><Search size={18} aria-hidden="true" />
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Nome ou categoria" />
      </div></label>
      {categories.length > 0 && <div className="vs-filters" role="group" aria-label="Categorias">
        {["", ...categories].map(name => <button className="vs-secondary" key={name} type="button"
          aria-pressed={category === name} onClick={() => setCategory(name)}>{name || "Todos"}</button>)}
      </div>}
    </>;
  }

  return <section className="vs-store" data-layout={theme.layout} data-font={theme.font} data-sales-mode={catalog.sales_mode ?? "catalog"}
    style={{ "--vs-accent": accent.bg, "--vs-ink": accent.fg } as CSSProperties}>
    <header className="vs-top">
      {preview ? <strong>{theme.name}</strong> : <Link to="/loja/$slug" params={{ slug }} className="vs-brand">
        {theme.logo && <img src={theme.logo} alt="" />}{theme.name}
      </Link>}
      {isStorefront && !preview && <nav className="vs-store-menu" aria-label="Navegação da loja"><a href="#produtos">Produtos</a>{contact && <a href={contact} target="_blank" rel="noopener noreferrer">Contato</a>}</nav>}
      {!preview && <div className="vs-actions">
        {contact && <a href={contact} target="_blank" rel="noopener noreferrer" className="vs-secondary" aria-label="Falar com a loja"><CircleHelp size={19} aria-hidden="true" /></a>}
        {onOpenBag && <button type="button" className="vs-secondary" onClick={onOpenBag}><ShoppingBag size={18} aria-hidden="true" /> Sacola ({cartCount})</button>}
      </div>}
    </header>
    {productId ? <div className="vs-wrap">
      <Link to="/loja/$slug" params={{ slug }} className="vs-back"><ArrowLeft size={18} aria-hidden="true" /> Voltar à vitrine</Link>
      {selected ? <><ProductDetail key={selected.id} product={selected} phone={productPhone} onAdd={onAdd} />
        {theme.layout === "atelier" && products.length > 1 && <section className="vs-related">
          <h2>Da mesma vitrine</h2><div className="vs-products">{products.filter(product => product.id !== selected.id).slice(0, 4).map(product =>
            <ProductTile key={product.id} product={product} slug={slug} onAdd={onAdd} phone={productPhone} />)}</div>
        </section>}
      </> : <h1>Produto indisponível</h1>}
    </div> : <>
      {theme.banner ? <figure className="vs-banner"><img src={theme.banner} alt={`Banner de ${theme.name}`} fetchPriority="high" /></figure> :
        <div className="vs-masthead">{theme.segment && <p>{theme.segment}</p>}<h1>{theme.name}</h1></div>}
      <div className="vs-wrap vs-discovery">
        <div className="vs-discovery-head">
          <div>{theme.banner && <h1 className="vs-store-title">{theme.name}</h1>}<h2>{isStorefront ? "Nossa coleção" : theme.layout === "atelier" ? "Coleções" : "Produtos"}</h2>{isStorefront && <p className="vs-store-intro">{products.length} {products.length === 1 ? "produto disponível" : "produtos disponíveis"} para você conhecer.</p>}</div>
          {theme.layout === "colecao" && categories.length > 0 && <a href="#produtos" className="vs-back">Explorar produtos <ArrowRight size={17} aria-hidden="true" /></a>}
        </div>
        <div className="vs-browse">
          <div className="vs-controls">{filters()}</div>
          <div className="vs-results" id="produtos">
            {results.length ? <div className="vs-products">{results.map(product => <ProductTile key={product.id}
              product={product} slug={slug} preview={preview} phone={productPhone} onAdd={onAdd} />)}</div> :
              <p className="vs-empty" role="status">{query || category ? "Nenhum produto corresponde à busca." : "Nenhum produto publicado."}</p>}
          </div>
        </div>
      </div>
    </>}
    {isStorefront && !preview && <div className="vs-wrap vs-store-checkout-information" role="status">
      <Info size={20} aria-hidden="true" />
      <div><strong>Atendimento para compras</strong><p>O checkout online ainda não está disponível. Explore os produtos e entre em contato com a loja para consultar condições de compra.</p></div>
      {contact && <a href={contact} target="_blank" rel="noopener noreferrer"><MessageCircle size={17} aria-hidden="true" /> Falar com a loja</a>}
    </div>}
    {!preview && <footer className="vs-footer"><span>{theme.name}</span>{contact && <a href={contact}>Contato da loja</a>}</footer>}
  </section>;
}
