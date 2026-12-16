import { PendingProducts } from "../../../../components/page-pending";
import { SubcategoryNavigation, CategoryMenuArrow, categoryTitle, hasSubcategories } from "../../shared/subcategory-navigation";
import {FloatingContact} from "./floating-contact";
import "./foundation.css";
import { ResilientImage } from "./media";
import { categoryImageSources } from "../../shared/category-image-sources";
import type { StorefrontProps } from "../../shared/contracts";
import { useStorefrontCategory } from "../../shared/category-navigation";
import { storefrontPaletteStyle } from "../../config/palette";
import { Link } from "@tanstack/react-router";
import { ChevronRight, Search, ShoppingBag } from "lucide-react";
import { Fragment, useState, type CSSProperties } from "react";
import type { Catalog, Product } from "../../../../lib/catalog";
import { resolveStorefront } from "../../config/resolve";
import { getBanners,getLayoutBanners,hasLayoutBanners } from "../../config/banners";
import { typePair } from "../../config/identity";
import { layoutSettings } from "../../config/layout-settings";
import { savedHomeBlocks,sectionTitle } from "../../config/builder";
import "./builder.css";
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
  const [previewProduct, setPreviewProduct] = useState<string>();
  const { slug, theme } = catalog;
  const [category, setCategory] = useStorefrontCategory(slug, preview);
  const paletteStyle = storefrontPaletteStyle(theme.palette);
  const model = resolveStorefront(catalog, listing ? "" : query, category);
  const { settings, purchase, results, products, categories } = model;
  const current = preview ? previewProduct : productId;
  const selected = products.find(product => product.id === current);
  const phone = purchase.showWhatsappButton && !preview ? theme.whatsapp : undefined;
  const add = purchase.showAddButton ? onAdd : undefined;
  const pricing = purchase.showPrice ? { ...settings, pixPercent: catalog.sales_mode === "storefront" ? undefined : settings?.pixPercent } : undefined;
  const banners = getBanners(theme);
  const deviceBanners=hasLayoutBanners(theme,catalog.sales_mode);
  const classico = theme.settingsByLayout?.classico;
  const composed=savedHomeBlocks(theme,catalog.sales_mode);
  const departmentTitle = sectionTitle(theme,"categories",classico?.departmentTitle?.trim() || "Compre por departamento",catalog.sales_mode);
  const productsTitle = sectionTitle(theme,"products",classico?.productsTitle?.trim() || "Compre na loja",catalog.sales_mode);
  const shelves = buildStorefrontShelves(categories, products, model.columns);
  const home = !query.trim() && !category && !allProducts;
  const curatedHome = home && shelves.length > 0;
  const scrollToProducts = () => document.getElementById("produtos")?.scrollIntoView();
  function chooseCategory(name: string) {
    setCategory(name);
    setQuery("");
    setPreviewProduct(undefined);
    if (preview) requestAnimationFrame(scrollToProducts);
  }
  const grid = (items: Product[]) => <div className="catalog-product-grid">{items.map(product =>
    <ClassicProductCard key={product.id} product={product} slug={slug} preview={preview} open={() => setPreviewProduct(product.id)}
      onAdd={add} phone={phone} pricing={pricing}
      onDemoBuy={catalog.id === "demo" && purchase.showWhatsappButton ? () => setDemoNotice(`Compra demonstrativa: ${product.name}.`) : undefined} />
  )}</div>;
  const brand = <>{theme.logo && <ResilientImage sources={[theme.logo]} alt="" fallback={null}/>}<span title={theme.name}>{theme.name}</span></>;

  const sections = {
    banner: home && (deviceBanners?<div className="virtual-home">{(["desktop","mobile"] as const).map(device=>{
      const urls=getLayoutBanners(theme,device);
      return urls.length?<div key={device} className={"classic-builder-banner-"+device}><div className="virtual-hero"><BannerCarousel urls={urls} title={theme.headline||theme.name} onCampaignClick={()=>{if(!order.includes("products")){setAllProducts(true);requestAnimationFrame(scrollToProducts);}}}/></div></div>:null;
    })}</div>:banners.length > 0 && <div className="virtual-home">
      <div className="virtual-hero"><BannerCarousel urls={banners} title={theme.headline || theme.name} onCampaignClick={() => { if (!order.includes("products")) { setAllProducts(true); requestAnimationFrame(scrollToProducts); } }} /></div>
    </div>),
    categories: home && settings?.showCategories !== false && categories.length > 0 && <div className="virtual-home">
      <nav className="virtual-departments" aria-label="Compre por departamento">
        <h2>{departmentTitle}</h2>
        <ul>{categories.slice(0, 6).map(name => {
          const sources = categoryImageSources(products, name, catalog.categoryPhotos?.[name]);
          const button=<button type="button" onClick={() => chooseCategory(name)}>
            {sources.length > 0 && <span className="virtual-department-cover">
              <ResilientImage sources={sources} alt="" loading="lazy" fallback={null}/>
            </span>}
            <span>{name}</span>
          </button>;
          return <li key={name}>{hasSubcategories(catalog,name)?<div className="shop-category-card">{button}<CategoryMenuArrow catalog={catalog} parent={name} category={category} onSelect={chooseCategory}/></div>:button}</li>;
        })}</ul>
      </nav>
    </div>,
    products: <div id="produtos" className="atelier-main">
      <h2 className="virtual-product-heading">{(curatedHome||home&&composed) ? productsTitle  : categoryTitle(catalog,category) || "Produtos"}</h2>
      {!home && <button type="button" onClick={() => { chooseCategory(""); setAllProducts(false); }}>Voltar à vitrine</button>}
      {settings?.showCategories!==false&&<SubcategoryNavigation catalog={catalog} category={category} onSelect={chooseCategory}/>}
      {curatedHome ? <div className="atelier-home">
        {shelves.map(({ category: name, items }, index) => <Fragment key={name}>
          <section className="atelier-shelf" data-shelf-count={items.length} aria-label={name}>
          <div className="atelier-section-title"><h2>{name}</h2><button type="button" onClick={() => chooseCategory(name)}>Ver coleção <ChevronRight size={16} aria-hidden /></button></div>
          {grid(items)}
        </section>
        {index === 2 && classico?.middleBanner && <div className="classic-section-banner" aria-label="Banner intermediário">
          <ResilientImage sources={[classico.middleBanner]} alt="Banner intermediário da loja" loading="lazy" fallback={null}/>
        </div>}
        </Fragment>)}
        {classico?.bottomBanner && <div className="classic-section-banner" aria-label="Banner final">
          <ResilientImage sources={[classico.bottomBanner]} alt="Banner final da loja" loading="lazy" fallback={null}/>
        </div>}
        <div className="atelier-see-all"><p>Veja todos os produtos disponíveis na loja.</p>
          <button type="button" onClick={() => { setAllProducts(true); scrollToProducts(); }}>Ver todos os produtos <ChevronRight size={16} aria-hidden /></button>
        </div>
      </div> : results.length ? grid(results) : listing?.loading ? null : <p role="status">Nenhum produto encontrado.</p>}
      {!curatedHome && <>{listing?.loading && <PendingProducts/>}
      {listing?.failed && <p role="alert">Não foi possível carregar os produtos. <button type="button" onClick={listing.retry}>Tentar novamente</button></p>}
      {!listing?.loading && !listing?.failed && listing?.hasMore && <button className="button" data-layout-control="classico" data-control-kind="button" data-variant="primary" type="button" onClick={listing.loadMore}>Carregar mais produtos</button>}</>}
    </div>,
  };
  const order = model.sectionOrder ?? layoutSettings.classico.sections;
  return <><div className="classico-store atelier-store virtual-store" data-storefront="classico" data-storefront-palette={paletteStyle ? "" : undefined}
    style={{ ...paletteStyle, "--classic-columns": model.columns, "--classic-font": typePair(theme.font).body, "--seg-body":typePair(theme.font).body,"--seg-heading":typePair(theme.font).heading } as CSSProperties}>
    <header className="virtual-header">
      {settings?.announcement && <p className="virtual-notice">{settings.announcement}</p>}
      <div className="virtual-masthead">
        {preview ? <button className="virtual-brand" type="button" onClick={() => setPreviewProduct(undefined)}>{brand}</button>
          : <Link className="virtual-brand" to="/loja/$slug" params={{ slug }}>{brand}</Link>}
        {!current && settings?.showSearch !== false && <form className="virtual-search" role="search" onSubmit={event => { event.preventDefault(); scrollToProducts(); }}>
          <input type="search" aria-label="Buscar produtos" placeholder="O que você está procurando?" value={query} onChange={event => setQuery(event.target.value)} />
          <button type="submit" aria-label="Buscar"><Search size={20} aria-hidden /></button>
        </form>}
        {purchase.showBag && onOpenBag && <button className="virtual-bag" type="button" onClick={onOpenBag} aria-label={`Abrir carrinho, ${cartCount} itens`}>
          <ShoppingBag size={20} aria-hidden /> <span><span className="virtual-bag-label">Carrinho </span>({cartCount})</span>
        </button>}
      </div>
    </header>
    {demoNotice && <p className="virtual-home" role="status">{demoNotice}</p>}
    {current ? <div className="atelier-main">
      <Back slug={slug} preview={preview} goBack={() => setPreviewProduct(undefined)} />
      {selected ? <><ClassicDetail key={selected.id} product={selected} slug={slug} demo={catalog.id === "demo"} settings={pricing}
        onAdd={add} onAddMany={add?onAddMany:undefined} phone={phone} footer={settings?.footer} />
        {model.showRelated && selected.category && grid(products.filter(product => product.id !== selected.id && product.category === selected.category).slice(0, model.columns))}
      </> : <h1>Produto indisponível</h1>}
    </div> : <>
      <h1 className="sr-only">{theme.name}</h1>
      {home&&composed?composed.map(block=>block.kind==="text"?<section key={block.id} data-builder-block={block.id} className="classic-builder-copy">{block.title&&<h2>{block.title}</h2>}{block.text&&<p>{block.text}</p>}</section>:block.kind==="banner"||block.kind==="categories"||block.kind==="products"?<div key={block.id}>{sections[block.kind]}</div>:null):order.map(id => <div key={id}>{sections[id]}</div>)}
      {!home && !order.includes("products") && sections.products}
    </>}
  </div><FloatingContact catalog={catalog} preview={preview}/></>;
}

export {ShoppingBag} from "./bag";
