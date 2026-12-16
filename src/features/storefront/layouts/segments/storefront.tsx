import { PendingProducts } from "../../../../components/page-pending";
import { SubcategoryNavigation, CategoryMenuArrow, categoryTitle, hasSubcategories, parentCategory } from "../../shared/subcategory-navigation";
import {FloatingContact} from "./floating-contact";
import "./foundation.css";
import { ResilientImage } from "./media";
import { storefrontPaletteStyle } from "../../config/palette";
import type { PublicListingControls } from "../../shared/use-public-catalog-listing";
import type { AddVariants } from "../../shared/multi-variant";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Heart, Search, ShoppingBag } from "lucide-react";
import type { CSSProperties } from "react";
import { readableAccent, type Catalog, type Product } from "../../../../lib/catalog";
import { typePair } from "../../config/identity";
import { BrandIcon } from "./brand-icon";
import { whatsappContact } from "../../shared/contact";
import type { AddProduct } from "../../shared/contracts";
import { Back, SegmentCard, SegmentDetail } from "./products";
import "./segments.css";
import { FashionCollections } from "./fashion-collections";
import { BannerCarousel } from "./banner-carousel";
import { getBanners,getLayoutBanners,hasLayoutBanners } from "../../config/banners";
import { savedHomeBlocks,sectionTitle } from "../../config/builder";
import "./builder.css";
import { useSegmentNavigation } from "./use-segment-navigation";
type Props={catalog:Catalog;productId?:string;onAdd?:AddProduct;onAddMany?:AddVariants;onOpenBag?:()=>void;cartCount?:number;preview?:boolean;listing?:PublicListingControls};
const preset={search:"Buscar peças e coleções",title:"Descubra a coleção"};
export function SegmentedStorefront({catalog,productId,onAdd,onAddMany,onOpenBag,cartCount=0,preview,listing:remoteListing}:Props){
  const {theme,slug}=catalog;
  const composed=savedHomeBlocks(theme,catalog.sales_mode);
  const {model,currentId,query,setQuery,favorites,onlyFavorites,
    setOnlyFavorites,previewProduct,setPreviewProduct,notice,setNotice,category,
    setCategory,results,browsing,enabled,backToListing,chooseCategory,toggle}=
    useSegmentNavigation(catalog,productId,preview,remoteListing);
  const paletteStyle=storefrontPaletteStyle(theme.palette);
  const {settings}=model;
  const demo=catalog.id==="demo";
  const fonts=typePair(theme.font);
  const accent=readableAccent(theme.accent);
  const pricing=model.purchase.showPrice?{...settings,pixPercent:catalog.sales_mode==="storefront"&&!demo?undefined:settings?.pixPercent}:undefined;
  const phone=model.purchase.showWhatsappButton&&!preview?theme.whatsapp:undefined;
  const contact=!preview?whatsappContact(theme.whatsapp):undefined;
  const add=model.purchase.showAddButton?onAdd:undefined;
  const selected=model.products.find(p=>p.id===currentId);
  const card=(product:Product)=><SegmentCard key={product.id} product={product} settings={pricing} segment="colecoes" demo={demo} onAdd={add} phone={phone} slug={slug} preview={preview}
    onDemoContact={demo&&model.purchase.showWhatsappButton?()=>setNotice("Demonstração de contato para "+product.name+"."):undefined}
    open={()=>setPreviewProduct(product.id)} favorite={favorites.includes(product.id)} toggleFavorite={()=>toggle(product.id)}/>;
  const logo=<ResilientImage sources={theme.logo?[theme.logo]:[]} alt={theme.name} fallback={<strong>{theme.name}</strong>}/>;
  const links=<>{model.categories.map(name=>{const active=parentCategory(catalog,category)===name;const button=<button type="button" key={name} aria-pressed={active} onClick={()=>chooseCategory(name)}>{name}</button>;return hasSubcategories(catalog,name)?<div className="shop-category-item" key={name}>{button}<CategoryMenuArrow catalog={catalog} parent={name} category={category} onSelect={chooseCategory}/></div>:button;})}</>;
  const search=settings?.showSearch!==false&&<form className="seg-search" onSubmit={event=>{event.preventDefault();backToListing();}}><Search size={20}/><input type="search" aria-label="Buscar produtos" placeholder={preset.search} value={query} onChange={e=>setQuery(e.target.value)}/></form>;
  const categories=enabled("categories")&&settings?.showCategories!==false&&!!model.categories.length&&!browsing&&<FashionCollections title={sectionTitle(theme,"categories","Explore as coleções",catalog.sales_mode)} categories={model.categories} products={model.products} covers={catalog.categoryPhotos} onSelect={chooseCategory}/>;
  const deviceBanners=hasLayoutBanners(theme,catalog.sales_mode);
  const banner=enabled("banner")&&!browsing&&(deviceBanners?<>{(["desktop","mobile"] as const).map(device=>{const urls=getLayoutBanners(theme,device);return urls.length?<section key={device} className={"seg-banner collections-builder-banner-"+device} data-store-banner><BannerCarousel urls={urls} title={theme.headline||theme.name} onCampaignClick={()=>{if(!enabled("products"))setQuery(" ");}}/></section>:null;})}</>:<section className="seg-banner" data-store-banner>
    {Array.isArray(theme.banners) && getBanners(theme).length ? <BannerCarousel urls={getBanners(theme)} title={theme.headline||theme.name} onCampaignClick={()=>{if(!enabled("products"))setQuery(" ");}}/> : theme.banner?<a href="#produtos" aria-label="Ver produtos da campanha" onClick={()=>{if(!enabled("products"))setQuery(" ");}}><ResilientImage sources={[theme.banner]} alt={theme.headline||theme.name} fetchPriority="high" fallback={<div className="seg-banner-fallback"><h2>{theme.headline||theme.name}</h2><span>Ver produtos <ArrowRight size={18} aria-hidden="true"/></span></div>}/></a>:<div className="seg-banner-fallback"><h2>{theme.headline||theme.name}</h2>{theme.segment&&<p>{theme.segment}</p>}<a href="#produtos">Ver produtos <ArrowRight size={18}/></a></div>}
  </section>);
  const listing=(enabled("products")||browsing)&&<section className="seg-listing" id="produtos">
    <div className="seg-list-head"><h2>{onlyFavorites?"Favoritos":categoryTitle(catalog,category)||sectionTitle(theme,"products",preset.title,catalog.sales_mode)}</h2><span role="status" data-store-count>{results.length} produtos</span></div>
    {!onlyFavorites&&settings?.showCategories!==false&&<SubcategoryNavigation catalog={catalog} category={category} onSelect={chooseCategory}/>}
    {results.length?<div className="seg-grid">{results.map(card)}</div>:remoteListing?.loading?null:<p className="seg-empty">Nenhum produto encontrado.</p>}
    {<>{remoteListing?.loading && <PendingProducts/>}
      {remoteListing?.failed && <p role="alert">Não foi possível carregar os produtos. <button type="button" onClick={remoteListing.retry}>Tentar novamente</button></p>}
      {!remoteListing?.loading && !remoteListing?.failed && remoteListing?.hasMore && <button className="button" data-layout-control="colecoes" data-control-kind="button" data-variant="primary" type="button" onClick={remoteListing.loadMore}>Carregar mais produtos</button>}</>}
  </section>;
  const sections={banner,categories,products:listing};
  const order: ("banner"|"categories"|"products")[]=model.sectionOrder??["banner","categories","products"];
  return <><section className={"seg-store seg-colecoes"+(currentId?" fashion-product-page":"")+(theme.buttonStyle==="outline"?" seg-outline":"")} data-storefront="colecoes" data-storefront-palette={paletteStyle ? "" : undefined}
    style={{...paletteStyle,"--seg-accent":paletteStyle?"var(--shop-primary)":accent.bg,"--seg-on-accent":paletteStyle?"var(--shop-on-primary)":accent.fg,"--seg-columns":model.columns,"--seg-heading":fonts.heading,"--seg-body":fonts.body,"--seg-radius":theme.radius==="sm"?"2px":theme.radius==="lg"?"16px":undefined} as CSSProperties}>
    {!preview&&!currentId&&<h1 className="sr-only">{theme.name}</h1>}
    {settings?.announcement&&<p className="seg-announcement">{settings.announcement}</p>}
    <header className="seg-header"><div className="seg-header-inner">
      {preview?<h2 className="seg-logo">{logo}</h2>:<Link className="seg-logo" to="/loja/$slug" params={{slug}}>{logo}</Link>}
      {search}
      <div className="seg-header-actions">
        {<button type="button" aria-pressed={onlyFavorites} aria-label="Favoritos" onClick={()=>{setOnlyFavorites(v=>!v);setCategory("");setQuery("");setPreviewProduct(undefined);}}><Heart size={23}/><span>Favoritos</span></button>}
        {contact&&<a href={contact} aria-label="Contato da loja" target="_blank" rel="noopener noreferrer"><BrandIcon name="whatsapp"/><span>Contato</span></a>}
        {model.purchase.showBag&&onOpenBag&&<button type="button" aria-label={"Sacola, "+cartCount+" itens"} onClick={onOpenBag}><ShoppingBag size={25}/><span>Sacola</span>{" "}<b className="seg-count" aria-hidden="true">{cartCount}</b></button>}
      </div></div>
    </header>
    {enabled("categories")&&settings?.showCategories!==false&&!!model.categories.length&&<nav className="seg-nav" aria-label="Categorias"><div>
      <button type="button" aria-pressed={!category&&!onlyFavorites} onClick={()=>chooseCategory("")}> Todos</button>{links}
    </div></nav>}
    {notice&&<p className="seg-notice" role="status">{notice} <button type="button" onClick={()=>setNotice("")}>Fechar</button></p>}
    {currentId?<div className="seg-content">{selected?<nav className="fashion-breadcrumb" aria-label="Localização do produto">{preview?<button type="button" onClick={()=>setPreviewProduct(undefined)}>Início</button>:<Link to="/loja/$slug" params={{slug}}>Início</Link>}{selected.category&&<><span aria-hidden="true">›</span><button type="button" onClick={()=>chooseCategory(selected.category||"")}>{selected.category}</button></>}<span aria-hidden="true">›</span><strong>{selected.name}</strong></nav>:<Back slug={slug} preview={preview} goBack={()=>setPreviewProduct(undefined)}/>}
      {selected?<SegmentDetail key={selected.id} slug={slug} product={selected} settings={pricing} footer={settings?.footer} segment="colecoes" demo={demo} onAdd={add} onAddMany={add?onAddMany:undefined} phone={phone} favorite={favorites.includes(selected.id)} toggleFavorite={()=>toggle(selected.id)} onDemoContact={demo&&model.purchase.showWhatsappButton?()=>setNotice("Demonstração de contato para "+selected.name+"."):undefined}/>:<h1>Produto indisponível</h1>}
      {selected&&model.showRelated&&model.products.some(p=>p.id!==selected.id&&p.category===selected.category)&&<section className="seg-listing"><div className="seg-list-head"><h2>Você também pode gostar</h2></div><div className="seg-grid">{model.products.filter(p=>p.id!==selected.id&&p.category===selected.category).slice(0,4).map(card)}</div></section>}
    </div>:<>{!browsing&&composed?composed.map(block=>block.kind==="text"?<section key={block.id} data-builder-block={block.id} className="collections-builder-copy">{block.title&&<h2>{block.title}</h2>}{block.text&&<p>{block.text}</p>}</section>:block.kind==="banner"||block.kind==="categories"||block.kind==="products"?<div key={block.id}>{sections[block.kind]}</div>:null):order.map(id=><div key={id}>{sections[id]}</div>)}{browsing&&!order.includes("products")&&listing}</>}
  </section><FloatingContact catalog={catalog} preview={preview}/></>;
}

export {ShoppingBag} from "./bag";
