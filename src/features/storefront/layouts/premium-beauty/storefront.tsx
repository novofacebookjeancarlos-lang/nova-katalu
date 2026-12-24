import {useState,type CSSProperties} from "react";
import {useNavigate,Link} from "@tanstack/react-router";
import {ShoppingBag,Search} from "lucide-react";
import type {StorefrontProps} from "../../shared/contracts";
import type {Product} from "../../../../lib/catalog";
import {money} from "../../../../lib/brand";
import {resolveStorefront} from "../../config/resolve";
import {storefrontPaletteStyle} from "../../config/palette";
import {featuredRail,orderedCategories,premiumCuration} from "../../config/premium-curation";
import {typePair} from "../../config/identity";
import {getDisplayPrice} from "../../shared/display-price";
import {ResilientImage} from "../../shared/resilient-image";
import {useStorefrontCategory} from "../../shared/category-navigation";
import {SubcategoryNavigation} from "../../shared/subcategory-navigation";
import {Back,ClassicDetail} from "../classico/detail";
import {PerfumeHero,CosmeticHero} from "./hero";
import "./beauty.css";

function ProductCard({product,showPrice,onOpen}:{product:Product;showPrice:boolean;onOpen:()=>void}){
 const amount=getDisplayPrice(product);
 return <button type="button" className="beauty-card" onClick={onOpen}><div className="beauty-card-photo"><ResilientImage sources={product.photos} alt={product.name} loading="lazy" fallback={<span>{product.name}</span>}/></div>
  <span className="beauty-card-category">{product.category}</span><h3>{product.name}</h3>{showPrice&&amount!=null&&<strong>{money(amount)}</strong>}{!product.variants.some(v=>v.stock>0)&&<span>Esgotado</span>}
 </button>;
}
export function BeautyStorefront(props:StorefrontProps){
 const {catalog,productId,preview,listing,cartCount=0,onOpenBag,onAdd,onAddMany}=props;
 const perfume=catalog.theme.layoutId==="premium-perfumaria";
 const [query,setQuery]=useState(""),[previewProduct,setPreviewProduct]=useState<string>();
 const [category,selectCategory]=useStorefrontCategory(catalog.slug,preview);
 const search=listing?.query??query,setSearch=listing?.setQuery??setQuery;
 const view=resolveStorefront(catalog,listing?"":search,category);
 const {settings,purchase,products,results,categories}=view;
 const current=preview?previewProduct:productId,selected=products.find(p=>p.id===current);
 const navigate=useNavigate();
 function open(id:string){if(preview)setPreviewProduct(id);else void navigate({to:"/loja/$slug/produto/$product",params:{slug:catalog.slug,product:id}});}
 function choose(name:string){setSearch("");selectCategory(name);setPreviewProduct(undefined);}
 const featured=(catalog.premiumHomeProducts?.length?catalog.premiumHomeProducts:products).filter(p=>settings?.showSoldOut!==false||p.variants.some(v=>v.stock>0));
 const curated=featuredRail(catalog,featured,perfume?4:6);
 const font=typePair(catalog.theme.font);
 const style={...storefrontPaletteStyle(catalog.theme.palette),"--beauty-heading":font.heading,"--beauty-font":font.body,"--beauty-columns":view.columns} as CSSProperties;
 const pricing=purchase.showPrice?{...settings,pixPercent:catalog.sales_mode==="storefront"?undefined:settings?.pixPercent}:undefined;
 const Hero=perfume?PerfumeHero:CosmeticHero;
 const brand=<ResilientImage sources={catalog.theme.logo?[catalog.theme.logo]:[]} alt={catalog.theme.name} fallback={<span>{catalog.theme.name}</span>}/>;
 return <div className="beauty-store" data-beauty-kind={perfume?"perfume":"cosmetic"} style={style}>
  {settings?.announcement&&<p className="beauty-announcement">{settings.announcement}</p>}
  <header className="beauty-header">
   {preview?<button type="button" className="beauty-brand" onClick={()=>choose("")}>{brand}</button>:<Link className="beauty-brand" to="/loja/$slug" params={{slug:catalog.slug}}>{brand}</Link>}
   {!current&&settings?.showSearch!==false&&<label className="beauty-search"><Search size={18}/><input type="search" aria-label="Buscar produtos" placeholder="Buscar produtos" value={search} onChange={e=>setSearch(e.target.value)}/></label>}
   {purchase.showBag&&onOpenBag&&<button type="button" className="beauty-bag" onClick={onOpenBag}><ShoppingBag size={20}/> <span>Sacola ({cartCount})</span></button>}
  </header>
  {current?<div className="beauty-detail" data-layout-boundary="classico"><div className="classico-store atelier-store virtual-store" data-storefront-palette={catalog.theme.palette?"":undefined}><Back slug={catalog.slug} preview={preview} goBack={()=>setPreviewProduct(undefined)}/>
   {selected?<ClassicDetail key={selected.id} product={selected} slug={catalog.slug} demo={catalog.id==="demo"} settings={pricing} onAdd={purchase.showAddButton?onAdd:undefined} onAddMany={purchase.showAddButton?onAddMany:undefined} phone={purchase.showWhatsappButton&&!preview?catalog.theme.whatsapp:undefined} footer={settings?.footer}/>:<p>Produto indisponível.</p>}
  </div></div>:<>
   {!category&&!search.trim()&&<Hero catalog={catalog} items={curated} onOpen={open} showPrice={purchase.showPrice}/>}
   <section className="beauty-collection"><div className="beauty-collection-heading"><h2>{category||"Descubra a coleção"}</h2>
   {settings?.showCategories!==false&&<nav className="beauty-categories" aria-label="Categorias"><button type="button" aria-pressed={!category} onClick={()=>choose("")}>Todos</button>{orderedCategories(categories,premiumCuration(catalog.theme).categoryOrder).map(c=><button key={c} type="button" aria-pressed={category===c} onClick={()=>choose(c)}>{c}</button>)}</nav>}</div>
   {settings?.showCategories!==false&&<SubcategoryNavigation catalog={catalog} category={category} onSelect={choose}/>}
   <div className="beauty-grid">{results.map(p=><ProductCard key={p.id} product={p} showPrice={purchase.showPrice} onOpen={()=>open(p.id)}/>)}</div>
   {!results.length&&!listing?.loading&&<p role="status">Nenhum produto encontrado.</p>}{listing?.loading&&<p role="status">Buscando produtos…</p>}{listing?.failed&&<button className="beauty-cta" type="button" onClick={listing.retry}>Tentar novamente</button>}{listing?.hasMore&&!listing.loading&&<button className="beauty-cta beauty-more" type="button" onClick={listing.loadMore}>Carregar mais produtos</button>}
   </section>
  </>}
 </div>;
}
