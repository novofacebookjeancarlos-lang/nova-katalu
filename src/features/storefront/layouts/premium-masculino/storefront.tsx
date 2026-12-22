import {useId,useState,type CSSProperties} from "react";
import {useNavigate,Link} from "@tanstack/react-router";
import {Search,ShoppingBag} from "lucide-react";
import type {StorefrontProps} from "../../shared/contracts";
import {useStorefrontCategory} from "../../shared/category-navigation";
import {resolveStorefront} from "../../config/resolve";
import {storefrontPaletteStyle} from "../../config/palette";
import {typePair} from "../../config/identity";
import {readableAccent} from "../../../../lib/catalog";
import {productPhotoSources} from "../../../../lib/product-photo";
import {subcategoryKey} from "../../shared/subcategory-key";
import {getLayoutBanners} from "../../config/banners";
import {ProductImage} from "./photo";
import {ProductRail} from "./rail";
import {Detail,Price} from "./detail";
import {MenswearFooter} from "./footer";
import "./storefront.css";
export function PremiumMenswear({catalog,productId,onAdd,onOpenBag,cartCount=0,preview,listing}:StorefrontProps){
 const {theme,slug}=catalog,navigate=useNavigate(),id=useId();
 const [localQuery,setLocalQuery]=useState(""),[previewProduct,setPreviewProduct]=useState<string>();
 const [category,setCategory]=useStorefrontCategory(slug,preview);
 const query=listing?.query??localQuery,setQuery=listing?.setQuery??setLocalQuery;
 const {settings,purchase,products,results,categories,columns}=resolveStorefront(catalog,listing?"":query,category);
 const product=products.find(p=>p.id===(preview?previewProduct:productId));
 const pricing=purchase.showPrice?{...settings,pixPercent:catalog.sales_mode==="storefront"?undefined:settings?.pixPercent}:undefined;
 const colors=readableAccent(theme.accent),font=typePair(theme.font);
 const style={"--pm-accent":colors.bg,"--pm-on-accent":colors.fg,"--pm-columns":columns,"--pm-font":font.body,"--pm-heading":font.heading,...storefrontPaletteStyle(theme.palette)} as CSSProperties;
 function open(product:string){if(preview)setPreviewProduct(product);else void navigate({to:"/loja/$slug/produto/$product",params:{slug,product}});}
 function home(){if(preview)setPreviewProduct(undefined);else void navigate({to:"/loja/$slug",params:{slug}});}
 function choose(name:string){setPreviewProduct(undefined);setQuery("");setCategory(name);}
 const sections=theme.settingsByLayout?.["premium-masculino"]?.sections??["banner","categories","products"];
 const banners=getLayoutBanners(theme,"desktop"),mobile=getLayoutBanners(theme,"mobile");
 return <div className="pm-store" style={style} data-button-style={theme.buttonStyle} data-radius={theme.radius}>
 {settings?.announcement&&<div className="pm-announcement">{settings.announcement}</div>}
 <header className="pm-header"><button type="button" className="pm-brand" onClick={home}>{theme.logo&&<ProductImage src={theme.logo} alt=""/>}{theme.name}</button>
 {purchase.showAddButton&&<button type="button" onClick={onOpenBag} className="pm-bag-toggle" aria-label={`Sacola, ${cartCount} itens`}><ShoppingBag size={22}/><span>{cartCount}</span></button>}</header>
 {product?<Detail key={product.id} catalog={catalog} product={product} pricing={pricing} phone={purchase.showWhatsappButton&&!preview?theme.whatsapp:undefined} onAdd={purchase.showAddButton?onAdd:undefined} onBack={home}/>:<main className="pm-main">
 {!query&&!category&&products.length>0&&<><section className="pm-intro"><div><h1>{theme.headline||theme.segment||"Coleção"}</h1><p>Deslize para explorar as peças</p></div><a href={"#"+id}>Ver coleção completa</a></section><ProductRail products={products.slice(0,12)} pricing={pricing} open={open}/></>}
 {sections.includes("banner")&&!query&&!category&&(banners[0]||mobile[0])&&<div className="pm-campaign"><div className="pm-desktop-banner"><ProductImage src={banners[0]} alt="Banner da coleção" eager/></div><div className="pm-mobile-banner"><ProductImage src={mobile[0]||banners[0]} alt="Banner da coleção" eager/></div></div>}
 <section className="pm-products" id={id}><div className="pm-list-head"><h2>{category?catalog.subcategories?.find(s=>subcategoryKey(s.id)===category)?.name||category:"Todas as peças"}</h2>{settings?.showSearch!==false&&<label className="pm-search"><Search size={19}/><input aria-label="Buscar produtos" placeholder="Buscar peças" value={query} onChange={e=>setQuery(e.target.value)}/></label>}</div>
 {sections.includes("categories")&&settings?.showCategories!==false&&<nav className="pm-categories" aria-label="Categorias"><button type="button" aria-pressed={!category} onClick={()=>choose("")}>Todas</button>{categories.map(name=><button type="button" key={name} aria-pressed={category===name} onClick={()=>choose(name)}>{name}</button>)}{catalog.subcategories?.filter(s=>s.category===category||subcategoryKey(s.id)===category).map(s=><button type="button" key={s.id} aria-pressed={category===subcategoryKey(s.id)} onClick={()=>choose(subcategoryKey(s.id))}>{s.name}</button>)}</nav>}
 {sections.includes("products")&&<><div className="pm-grid">{results.map(p=><article className="pm-card" key={p.id}>{preview?<button type="button" className="pm-card-photo" onClick={()=>open(p.id)} aria-label={p.name}><ProductImage sources={productPhotoSources(p)} alt={p.name}/></button>:<Link className="pm-card-photo" to="/loja/$slug/produto/$product" params={{slug,product:p.id}}><ProductImage sources={productPhotoSources(p)} alt={p.name}/></Link>}<button className="pm-product-name" type="button" onClick={()=>open(p.id)}>{p.name}</button><Price product={p} settings={pricing}/></article>)}</div>{!results.length&&!listing?.loading&&<p>{query||category?"Nenhuma peça encontrada.":"Esta coleção ainda não possui produtos disponíveis."}</p>}{listing?.loading&&<p role="status">Buscando peças…</p>}{listing?.failed&&<button type="button" onClick={listing.retry}>Tentar novamente</button>}{listing?.hasMore&&<button className="pm-more" type="button" disabled={listing.loading} onClick={listing.loadMore}>Ver mais peças</button>}</>}
 </section></main>}
 <MenswearFooter catalog={catalog}/>
 </div>;
}
