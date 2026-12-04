import { useStorefrontCategory } from "../../shared/category-navigation";
import { storefrontPaletteStyle } from "../../config/palette";
import type { AddVariants } from "../../shared/multi-variant";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Heart, Menu, Search, ShoppingBag } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { readableAccent, type Catalog, type Product } from "../../../../lib/catalog";
import { typePair } from "../../config/identity";
import { resolveStorefront } from "../../config/resolve";
import { BrandIcon } from "../../shared/store-footer";
import { whatsappContact } from "../../shared/contact";
import type { AddProduct } from "../../shared/product";
import { Back, SegmentCard, SegmentDetail, type Segment } from "./products";
import "./segments.css";
import { FashionCollections } from "./fashion-collections";
import { BannerCarousel } from "../../shared/banner-carousel";
import { getBanners } from "../../config/banners";
type Props={catalog:Catalog;productId?:string;onAdd?:AddProduct;onAddMany?:AddVariants;onOpenBag?:()=>void;cartCount?:number;preview?:boolean};
const presets:Record<Segment,{search:string;title:string;categoryTitle:string}> = {
  geral:{search:"O que você está procurando?",title:"Escolhas para você",categoryTitle:"Compre por departamento"},
  colecoes:{search:"Buscar peças e coleções",title:"Descubra a coleção",categoryTitle:"Explore as coleções"},
  sneakers:{search:"Busque seu próximo tênis",title:"Tênis em destaque",categoryTitle:"Encontre seu estilo"},
  rituais:{search:"Qual produto você procura?",title:"Seus próximos favoritos",categoryTitle:"Encontre seu ritual"},
};
export function SegmentedStorefront({catalog,productId,onAdd,onAddMany,onOpenBag,cartCount=0,preview}:Props){
  const navigate=useNavigate();
  const [query,setQuery]=useState("");
  const [size,setSize]=useState("");
  const [favorites,setFavorites]=useState<string[]>([]);
  const [onlyFavorites,setOnlyFavorites]=useState(false);
  const [previewProduct,setPreviewProduct]=useState<string>();
  const [notice,setNotice]=useState("");
  const {theme,slug}=catalog;
  const [category, setCategory] = useStorefrontCategory(slug, preview);
  const paletteStyle = storefrontPaletteStyle(theme.palette);
  const model=resolveStorefront(catalog,query,category);
  const segment=(model.layoutId==="fitness"?"geral":model.layoutId) as Segment;
  const preset=presets[segment];
  const {settings}=model;
  const demo=catalog.id==="demo";
  const fonts=typePair(theme.font);
  const accent=readableAccent(theme.accent);
  const pricing=model.purchase.showPrice?{...settings,pixPercent:catalog.sales_mode==="storefront"&&!demo?undefined:settings?.pixPercent}:undefined;
  const phone=model.purchase.showWhatsappButton&&!preview?theme.whatsapp:undefined;
  const contact=!preview?whatsappContact(theme.whatsapp):undefined;
  const add=model.purchase.showAddButton?onAdd:undefined;
  const currentId=preview?previewProduct:productId;
  const selected=model.products.find(p=>p.id===currentId);
  const sizes=segment==="sneakers"?[...new Set(model.products.flatMap(p=>p.variants.filter(v=>v.stock>0).map(v=>v.label)))].filter(s=>/^\d{2}$/.test(s)).sort():[];
  const results=model.results.filter(p=>(!onlyFavorites||favorites.includes(p.id))&&(!size||p.variants.some(v=>v.label===size&&v.stock>0)));
  const browsing=!!query||!!category||!!size||onlyFavorites;
  const enabled=(id:"banner"|"categories"|"products")=>!model.sectionOrder||model.sectionOrder.includes(id);
  function backToListing(){if(preview)setPreviewProduct(undefined);else if(currentId)void navigate({to:"/loja/$slug",params:{slug}});}
  function chooseCategory(name:string){setCategory(name);setOnlyFavorites(false);setSize("");setPreviewProduct(undefined);}
  function toggle(id:string){setFavorites(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);}
  const card=(product:Product)=><SegmentCard key={product.id} product={product} settings={pricing} segment={segment} demo={demo} onAdd={add} phone={phone} slug={slug} preview={preview}
    onDemoContact={demo&&model.purchase.showWhatsappButton?()=>setNotice("Demonstração de contato para "+product.name+"."):undefined}
    open={()=>setPreviewProduct(product.id)} favorite={favorites.includes(product.id)} toggleFavorite={()=>toggle(product.id)}/>;
  const logo=theme.logo?<img src={theme.logo} alt={theme.name}/>:<strong>{theme.name}</strong>;
  const links=<>{model.categories.map(name=><button type="button" key={name} aria-pressed={category===name} onClick={()=>chooseCategory(name)}>{name}</button>)}</>;
  const search=settings?.showSearch!==false&&(!currentId||segment==="colecoes")&&<form className="seg-search" onSubmit={event=>{event.preventDefault();backToListing();}}><Search size={20}/><input type="search" aria-label="Buscar produtos" placeholder={preset.search} value={query} onChange={e=>setQuery(e.target.value)}/></form>;
  const categories=enabled("categories")&&settings?.showCategories!==false&&!!model.categories.length&&!browsing&&(segment==="colecoes"?<FashionCollections categories={model.categories} products={model.products} onSelect={chooseCategory}/>:<section className="seg-categories" aria-label={preset.categoryTitle}>
    <h2>{preset.categoryTitle}</h2><div className="seg-category-grid">{model.categories.map(name=>{
      const src=model.products.find(p=>p.category===name&&p.photos.length)?.photos[0];
      return <button key={name} type="button" aria-label={"Ver categoria "+name} onClick={()=>chooseCategory(name)}>{src&&<img src={src} alt="" loading="lazy"/>}<span>{name}<ArrowRight size={16}/></span></button>;
    })}</div></section>);
  const banner=enabled("banner")&&!browsing&&<section className="seg-banner" data-store-banner>
    {Array.isArray(theme.banners) && getBanners(theme).length ? <BannerCarousel urls={getBanners(theme)} title={theme.headline||theme.name} onCampaignClick={()=>{if(!enabled("products"))setQuery(" ");}}/> : theme.banner?<a href="#produtos" aria-label="Ver produtos da campanha" onClick={()=>{if(!enabled("products"))setQuery(" ");}}><img src={theme.banner} alt={theme.headline||theme.name} fetchPriority="high"/></a>:<div className="seg-banner-fallback"><h2>{theme.headline||theme.name}</h2>{theme.segment&&<p>{theme.segment}</p>}<a href="#produtos">Ver produtos <ArrowRight size={18}/></a></div>}
  </section>;
  const listing=(enabled("products")||browsing)&&<section className="seg-listing" id="produtos">
    <div className="seg-list-head"><h2>{onlyFavorites?"Favoritos":category||preset.title}</h2><span role="status" data-store-count>{results.length} produtos</span></div>
    {segment==="sneakers"&&!!sizes.length&&<div className="seg-size-bar"><span>Filtrar por tamanho</span><button type="button" aria-pressed={!size} onClick={()=>setSize("")}>Todos</button>{sizes.map(n=><button type="button" key={n} aria-pressed={size===n} onClick={()=>setSize(n)}>{n}</button>)}</div>}
    {results.length?<div className="seg-grid">{results.map(card)}</div>:<p className="seg-empty">Nenhum produto encontrado.</p>}
  </section>;
  const sections={banner,categories,products:listing};
  const order: ("banner"|"categories"|"products")[]=model.sectionOrder??(segment==="geral"?["categories","banner","products"]:["banner","categories","products"]);
  return <section className={"seg-store seg-"+segment+(currentId&&segment==="colecoes"?" fashion-product-page":"")+(theme.buttonStyle==="outline"?" seg-outline":"")} data-storefront={segment} data-storefront-palette={paletteStyle ? "" : undefined}
    style={{...paletteStyle,"--seg-accent":paletteStyle?"var(--shop-primary)":accent.bg,"--seg-on-accent":paletteStyle?"var(--shop-on-primary)":accent.fg,"--seg-columns":model.columns,"--seg-heading":fonts.heading,"--seg-body":fonts.body,"--seg-radius":theme.radius==="sm"?"2px":theme.radius==="lg"?"16px":undefined} as CSSProperties}>
    {!preview&&!currentId&&<h1 className="sr-only">{theme.name}</h1>}
    {settings?.announcement&&<p className="seg-announcement">{settings.announcement}</p>}
    <header className="seg-header"><div className="seg-header-inner">
      {preview?<h2 className="seg-logo">{logo}</h2>:<Link className="seg-logo" to="/loja/$slug" params={{slug}}>{logo}</Link>}
      {search}
      <div className="seg-header-actions">
        {(!currentId||segment==="colecoes")&&<button type="button" aria-pressed={onlyFavorites} aria-label="Favoritos" onClick={()=>{setOnlyFavorites(v=>!v);setCategory("");setSize("");setQuery("");setPreviewProduct(undefined);}}><Heart size={23}/><span>Favoritos</span></button>}
        {contact&&<a href={contact} aria-label="Contato da loja" target="_blank" rel="noopener noreferrer"><BrandIcon name="whatsapp"/><span>Contato</span></a>}
        {model.purchase.showBag&&onOpenBag&&<button type="button" aria-label={"Sacola, "+cartCount+" itens"} onClick={onOpenBag}><ShoppingBag size={25}/><span>Sacola</span>{" "}<b className="seg-count" aria-hidden="true">{cartCount}</b></button>}
      </div></div>
    </header>
    {(!currentId||segment==="colecoes")&&enabled("categories")&&settings?.showCategories!==false&&!!model.categories.length&&<nav className="seg-nav" aria-label="Categorias"><div>
      <button type="button" aria-pressed={!category&&!onlyFavorites} onClick={()=>chooseCategory("")}>{segment==="geral"&&<Menu size={20}/>} Todos</button>{links}
    </div></nav>}
    {notice&&<p className="seg-notice" role="status">{notice} <button type="button" onClick={()=>setNotice("")}>Fechar</button></p>}
    {currentId?<div className="seg-content">{segment==="colecoes"&&selected?<nav className="fashion-breadcrumb" aria-label="Localização do produto">{preview?<button type="button" onClick={()=>setPreviewProduct(undefined)}>Início</button>:<Link to="/loja/$slug" params={{slug}}>Início</Link>}{selected.category&&<><span aria-hidden="true">›</span><button type="button" onClick={()=>chooseCategory(selected.category||"")}>{selected.category}</button></>}<span aria-hidden="true">›</span><strong>{selected.name}</strong></nav>:<Back slug={slug} preview={preview} goBack={()=>setPreviewProduct(undefined)}/>}
      {selected?<SegmentDetail key={selected.id} slug={slug} product={selected} settings={pricing} footer={settings?.footer} segment={segment} demo={demo} onAdd={add} onAddMany={add?onAddMany:undefined} phone={phone} favorite={favorites.includes(selected.id)} toggleFavorite={()=>toggle(selected.id)} onDemoContact={demo&&model.purchase.showWhatsappButton?()=>setNotice("Demonstração de contato para "+selected.name+"."):undefined}/>:<h1>Produto indisponível</h1>}
      {selected&&model.showRelated&&model.products.some(p=>p.id!==selected.id&&p.category===selected.category)&&<section className="seg-listing"><div className="seg-list-head"><h2>Você também pode gostar</h2></div><div className="seg-grid">{model.products.filter(p=>p.id!==selected.id&&p.category===selected.category).slice(0,4).map(card)}</div></section>}
    </div>:<>{order.map(id=><div key={id}>{sections[id]}</div>)}{browsing&&!order.includes("products")&&listing}</>}
  </section>;
}
