import {FloatingContact} from "./floating-contact";
import "./foundation.css";
import { ResilientImage } from "./media";
import { categoryImageSources } from "../../shared/category-image-sources";
import type { StorefrontProps } from "../../shared/contracts";
import { useStorefrontCategory } from "../../shared/category-navigation";
import { storefrontPaletteStyle } from "../../config/palette";
import { Link } from "@tanstack/react-router";
import { ChevronRight, CreditCard, Menu, RotateCcw, Search, ShoppingBag, Truck } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type CSSProperties } from "react";
import { readableAccent, type Product } from "../../../../lib/catalog";
import { resolveStorefront } from "../../config/resolve";
import { getBanners } from "../../config/banners";
import { typePair } from "../../config/identity";
import { layoutSettings } from "../../config/layout-settings";
import { paymentLabels } from "../../config/footer";
import { BannerCarousel } from "./banner-carousel";
import { Back, ClassicDetail } from "./detail";
import { ClassicProductCard } from "./card";
import { buildStorefrontShelves } from "./merchandising";
import "./classico.css";

export function ClassicStorefront({ catalog, productId, onAdd, onAddMany, onOpenBag, cartCount = 0, preview, listing }: StorefrontProps) {
  const [demoNotice, setDemoNotice] = useState("");
  const [localQuery, setLocalQuery] = useState("");
  const query = listing?.query ?? localQuery;
  const setQuery = listing?.setQuery ?? setLocalQuery;
  const [allProducts, setAllProducts] = useState(false);
  const departmentsMenu = useRef<HTMLDetailsElement>(null);
  const [previewProduct, setPreviewProduct] = useState<string>();
  const { slug, theme } = catalog;
  const [category, setCategory] = useStorefrontCategory(slug, preview);
  const paletteStyle = storefrontPaletteStyle(theme.palette);
  const accent = readableAccent(theme.accent);
  const fonts = typePair(theme.font);
  const model = resolveStorefront(catalog, listing ? "" : query, category);
  const { settings, purchase, results, products } = model;
  const categories = [...model.categories].sort((a,b)=>a.localeCompare(b,"pt-BR"));
  const current = preview ? previewProduct : productId;
  const selected = products.find(product => product.id === current);
  const phone = purchase.showWhatsappButton && !preview ? theme.whatsapp : undefined;
  const add = purchase.showAddButton ? onAdd : undefined;
  const pricing = purchase.showPrice ? { ...settings, pixPercent: catalog.sales_mode === "storefront" ? undefined : settings?.pixPercent } : undefined;
  const rootRef=useRef<HTMLDivElement>(null);
  const [mobile,setMobile]=useState(false);
  useEffect(()=>{const root=rootRef.current;if(!root)return;const sync=()=>setMobile(root.clientWidth<=600);sync();const observer=new ResizeObserver(sync);observer.observe(root);return()=>observer.disconnect()},[]);
  const commonBanners=getBanners(theme);
  const mobileBanners=getBanners({banners:theme.settingsByLayout?.classico?.mobileBanners??[]});
  const banners=mobile&&mobileBanners.length?mobileBanners:commonBanners;
  const footer = settings?.footer;
  const payments = catalog.sales_mode === "storefront" ? [] : [...(footer?.payments ?? []).map(name => paymentLabels[name]), ...(footer?.cashPayment ? ["Dinheiro"] : [])];
  const delivery = catalog.sales_mode !== "storefront" && (footer?.delivery === true || footer?.pickup === true);
  const deliveryLabel = footer?.delivery === true && footer?.pickup === true ? "Entrega e retirada" : footer?.pickup === true ? "Retirada na loja" : "Entrega";
  const classico = theme.settingsByLayout?.classico;
  const departmentTitle = classico?.departmentTitle?.trim() || "Compre por departamento";
  const productsTitle = classico?.productsTitle?.trim() || "Compre na loja";
  const shelves = buildStorefrontShelves(categories, products, model.columns);
  const home = !query.trim() && !category && !allProducts;
  const curatedHome = home && shelves.length > 0;
  const scrollToProducts = () => document.getElementById("produtos")?.scrollIntoView();
  function chooseCategory(name: string) {
    if (departmentsMenu.current) departmentsMenu.current.open = false;
    setAllProducts(false);
    setCategory(name);
    setQuery("");
    setPreviewProduct(undefined);
    if (preview) requestAnimationFrame(scrollToProducts);
  }
  function browseAll() {
    chooseCategory("");
    setAllProducts(true);
    requestAnimationFrame(scrollToProducts);
  }
  function submitSearch() {
    if (current || category) { setCategory(""); setPreviewProduct(undefined); }
    setAllProducts(false);
    requestAnimationFrame(scrollToProducts);
  }
  const grid = (items: Product[]) => <div className="catalog-product-grid">{items.map(product =>
    <ClassicProductCard key={product.id} product={product} slug={slug} preview={preview} open={() => setPreviewProduct(product.id)}
      onAdd={add} phone={phone} pricing={pricing}
      onDemoBuy={catalog.id === "demo" && purchase.showWhatsappButton ? () => setDemoNotice(`Compra demonstrativa: ${product.name}.`) : undefined} />
  )}</div>;
  const brand = <>{theme.logo && <ResilientImage sources={[theme.logo]} alt="" width={64} height={64} fallback={null}/>}<span title={theme.name}>{theme.name}</span></>;

  const sectionBanner = (url: string, label: string) => <div className="classic-section-banner" aria-label={label}><ResilientImage sources={[url]} alt={label} loading="lazy" fallback={null}/></div>;
  const sections = {
    banner: home && banners.length > 0 && <div className="virtual-home">
      <div className="virtual-hero"><BannerCarousel key={mobile&&mobileBanners.length?"mobile":"shared"} urls={banners} title={theme.headline || theme.name} onCampaignClick={() => { if (!order.includes("products")) { setAllProducts(true); requestAnimationFrame(scrollToProducts); } }} /></div>
      {(delivery || footer?.shipping?.trim() || payments.length > 0 || footer?.returns?.trim()) && <ul className="classic-benefits" aria-label="Informações da loja">
        {(delivery || footer?.shipping?.trim()) && <li><Truck size={24} aria-hidden="true"/><span><strong>{delivery ? deliveryLabel : "Frete e entregas"}</strong><small>{footer?.shipping?.trim() ? "Confira as condições da loja" : "Consulte as opções ao pedir"}</small></span></li>}
        {payments.length > 0 && <li><CreditCard size={24} aria-hidden="true"/><span><strong>Formas de pagamento</strong><small>{payments.join(" · ")}</small></span></li>}
        {footer?.returns?.trim() && <li><RotateCcw size={24} aria-hidden="true"/><span><strong>Trocas e devoluções</strong><small>Política disponível na loja</small></span></li>}
      </ul>}
    </div>,
    categories: home && settings?.showCategories !== false && categories.length > 0 && <div className="virtual-home">
      <nav className="virtual-departments" aria-label="Compre por departamento">
        <h2>{departmentTitle}</h2>
        <ul>{categories.slice(0, 6).map(name => {
          const sources = categoryImageSources(products, name, catalog.categoryPhotos?.[name]);
          return <li key={name}><button type="button" onClick={() => chooseCategory(name)}>
            {sources.length > 0 && <span className="virtual-department-cover">
              <ResilientImage sources={sources} alt="" loading="lazy" fallback={null}/>
            </span>}
            <span className="virtual-department-name">{name}<ChevronRight size={16} aria-hidden="true"/></span>
          </button></li>;
        })}</ul>
      </nav>
    </div>,
    products: <div id="produtos" className="atelier-main">
      <h2 className="virtual-product-heading">{curatedHome ? productsTitle : category || "Produtos"}</h2>
      {!home && <div className="classic-list-tools"><button type="button" className="classic-clear" onClick={() => { chooseCategory(""); setAllProducts(false); }}>Voltar à vitrine</button>
        {settings?.showCategories !== false && categories.length > 0 && <label className="classic-list-filter">Departamento<select aria-label="Filtrar por departamento" value={category} onChange={event => event.target.value ? chooseCategory(event.target.value) : browseAll()}><option value="">Todos os departamentos</option>{categories.map(name => <option key={name} value={name}>{name}</option>)}</select></label>}</div>}
      {curatedHome ? <div className="atelier-home">
        {shelves.map(({ category: name, items }, index) => <Fragment key={name}>
          <section className="atelier-shelf" data-shelf-count={items.length} aria-label={name}>
          <div className="atelier-section-title"><h2>{name}</h2><button type="button" onClick={() => chooseCategory(name)}>Ver coleção <ChevronRight size={16} aria-hidden /></button></div>
          {grid(items)}
        </section>
        {index === Math.min(2,shelves.length-1) && classico?.middleBanner && sectionBanner(classico.middleBanner,"Banner intermediário da loja")}
        </Fragment>)}
        {classico?.bottomBanner && sectionBanner(classico.bottomBanner,"Banner final da loja")}
        <div className="atelier-see-all"><p>Veja todos os produtos disponíveis na loja.</p>
          <button type="button" onClick={browseAll}>Ver todos os produtos <ChevronRight size={16} aria-hidden /></button>
        </div>
      </div> : results.length ? grid(results) : listing?.loading ? null : <p role="status">Nenhum produto encontrado.</p>}
      {home && !curatedHome && classico?.middleBanner && sectionBanner(classico.middleBanner,"Banner intermediário da loja")}
      {home && !curatedHome && classico?.bottomBanner && sectionBanner(classico.bottomBanner,"Banner final da loja")}
      {!curatedHome && <>{listing?.loading && <p role="status">Carregando produtos…</p>}
      {listing?.failed && <p role="alert">Não foi possível carregar os produtos. <button type="button" onClick={listing.retry}>Tentar novamente</button></p>}
      {!listing?.loading && !listing?.failed && listing?.hasMore && <button className="button" data-layout-control="classico" data-control-kind="button" data-variant="primary" type="button" onClick={listing.loadMore}>Carregar mais produtos</button>}</>}
    </div>,
  };
  const order = model.sectionOrder ?? layoutSettings.classico.sections;
  return <><div ref={rootRef} className="classico-store atelier-store virtual-store" data-storefront="classico" data-storefront-palette={paletteStyle ? "" : undefined} data-classic-button-style={theme.buttonStyle??"solid"}
    style={{ ...paletteStyle, "--classic-columns": model.columns, "--classic-font": fonts.body, "--seg-body":fonts.body,"--seg-heading":fonts.heading, "--classic-accent":accent.bg,"--classic-on-accent":accent.fg, "--classic-card-radius":theme.radius==="lg"?"var(--vt-radius-xl)":theme.radius==="md"?"var(--vt-radius-md)":"var(--vt-radius-sm)" } as CSSProperties}>
    <header className="virtual-header">
      {settings?.announcement && <p className="virtual-notice">{settings.announcement}</p>}
      <div className="virtual-masthead">
        {preview ? <button className="virtual-brand" type="button" onClick={() => chooseCategory("")}>{brand}</button>
          : <Link className="virtual-brand" to="/loja/$slug" params={{ slug }} search={{categoria:undefined}} onClick={() => {setQuery("");setAllProducts(false);}}>{brand}</Link>}
        {settings?.showSearch !== false && <form className="virtual-search" role="search" onSubmit={event => { event.preventDefault(); submitSearch(); }}>
          <input type="search" aria-label="Buscar produtos" placeholder="O que você está procurando?" value={query} onChange={event => setQuery(event.target.value)} />
          <button type="submit" aria-label="Buscar"><Search size={20} aria-hidden /><span>Buscar</span></button>
        </form>}
        {purchase.showBag && onOpenBag && <button className="virtual-bag" type="button" onClick={onOpenBag} aria-label={`Abrir carrinho, ${cartCount} itens`}>
          <ShoppingBag size={24} aria-hidden /> <span className="virtual-bag-label">Meu carrinho</span><span className="virtual-bag-count" aria-hidden="true">{cartCount}</span>
        </button>}
      </div>
      {settings?.showCategories !== false && categories.length > 0 && <nav className="classic-navigation" aria-label="Navegação principal">
        <div className="virtual-home classic-navigation-inner">
          <details ref={departmentsMenu} className="classic-departments-menu"><summary aria-label="Departamentos"><Menu size={20} aria-hidden="true"/><span>Departamentos</span></summary>
            <ul><li><button type="button" onClick={browseAll}>Todos os produtos</button></li>{categories.map(name => <li key={name}><button type="button" aria-pressed={category === name} onClick={() => chooseCategory(name)}>{name}</button></li>)}</ul>
          </details>
          <div className="classic-nav-links">{categories.slice(0, 6).map(name => <button key={name} type="button" aria-pressed={category === name} onClick={() => chooseCategory(name)}>{name}</button>)}
            <button type="button" onClick={browseAll}>Todos os produtos <ChevronRight size={16} aria-hidden="true"/></button></div>
        </div>
      </nav>}
    </header>
    {demoNotice && <p className="virtual-home" role="status">{demoNotice}</p>}
    {current ? <div className="atelier-main">
      <Back slug={slug} preview={preview} goBack={() => setPreviewProduct(undefined)} />
      {selected ? <><ClassicDetail key={selected.id} product={selected} slug={slug} demo={catalog.id === "demo"} settings={pricing}
        onAdd={add} onAddMany={add?onAddMany:undefined} phone={phone} footer={settings?.footer} />
        {model.showRelated && selected.category && products.some(product => product.id !== selected.id && product.category === selected.category) && <section className="classic-related" aria-label="Produtos relacionados"><h2>Você também pode gostar</h2>{grid(products.filter(product => product.id !== selected.id && product.category === selected.category).slice(0, model.columns))}</section>}
      </> : <h1>Produto indisponível</h1>}
    </div> : <>
      <h1 className="sr-only">{theme.name}</h1>
      {order.map(id => <div key={id}>{sections[id]}</div>)}
      {!home && !order.includes("products") && sections.products}
    </>}
  </div><FloatingContact catalog={catalog} preview={preview}/></>;
}

export {ShoppingBag} from "./bag";
