import {useId,useState,type CSSProperties} from "react";
import {useNavigate,Link} from "@tanstack/react-router";
import {Search} from "lucide-react";
import type {StorefrontProps} from "../../shared/contracts";
import {useStorefrontCategory} from "../../shared/category-navigation";
import {featuredRail,orderedCategories,premiumCuration} from "../../config/premium-curation";
import {resolveStorefront} from "../../config/resolve";
import {storefrontPaletteStyle} from "../../config/palette";
import {typePair} from "../../config/identity";
import {readableAccent} from "../../../../lib/catalog";
import {productPhotoSources} from "../../../../lib/product-photo";
import {publicMediaPath} from "../../../security-foundation/private-preview-path";
import {subcategoryKey} from "../../shared/subcategory-key";
import {getLayoutBanners} from "../../config/banners";
import {ProductImage} from "./photo";
import {ProductRail} from "./rail";
import {Reveal} from "./stillform/reveal";
import {NorteManifesto,NorteLookbook,NorteFooter} from "./demo-editorial";
import {StudioHeader} from "./stillform/header";
import {Detail,Price} from "./detail";
import {MenswearFooter} from "./footer";
import "./storefront.css";
import "./norte.css";
export function PremiumMenswear({catalog,productId,onAdd,onAddMany,onOpenBag,cartCount=0,preview,listing}:StorefrontProps){
 const {theme,slug}=catalog,navigate=useNavigate(),id=useId();
 const demo=catalog.id==="demo"&&slug==="~premium-masculino";
 const showEditorial=demo&&!preview;
 const [localQuery,setLocalQuery]=useState(""),[previewProduct,setPreviewProduct]=useState<string>(),[browseAll,setBrowseAll]=useState(false);
 const [category,setCategory]=useStorefrontCategory(slug,preview);
 const query=listing?.query??localQuery,setQuery=listing?.setQuery??setLocalQuery;
 const {settings,purchase,products,results,categories,columns}=resolveStorefront(catalog,listing?"":query,category);
 const product=products.find(p=>p.id===(preview?previewProduct:productId));
 const pricing=purchase.showPrice?{...settings,pixPercent:catalog.sales_mode==="storefront"?undefined:settings?.pixPercent}:undefined;
 const colors=readableAccent(theme.accent),font=typePair(theme.font);
 const purchaseProps={catalog,pricing,phone:purchase.showWhatsappButton&&!preview?theme.whatsapp:undefined,onAdd:purchase.showAddButton?onAdd:undefined,onAddMany:purchase.showAddButton?onAddMany:undefined,demo};
 const style={"--pm-accent":colors.bg,"--pm-on-accent":colors.fg,"--pm-columns":columns,"--pm-font":font.body,"--pm-heading":font.heading,...storefrontPaletteStyle(theme.palette)} as CSSProperties;
 function open(product:string){if(preview)setPreviewProduct(product);else void navigate({to:"/loja/$slug/produto/$product",params:{slug,product}});}
 function home(){setBrowseAll(false);setQuery("");setCategory("");if(preview)setPreviewProduct(undefined);else void navigate({to:"/loja/$slug",params:{slug}});}
 function choose(name:string,all=false){setPreviewProduct(undefined);setBrowseAll(all);setQuery("");setCategory(name);}
 const sections=theme.settingsByLayout?.["premium-masculino"]?.sections??["banner","categories","products"];
 const banners=getLayoutBanners(theme,"desktop"),mobile=getLayoutBanners(theme,"mobile");
 // Filter first, then cap the physical rail; the catalog grid still shows all products.
 const browsing=Boolean(query.trim()||category||browseAll);
 const homeSource=catalog.premiumHomeProducts?.length?catalog.premiumHomeProducts:products;
 const railSource=(browsing?results:homeSource).filter(p=>{const front=productPhotoSources(p)[0];return Boolean(front&&(preview||publicMediaPath(front)))&&(settings?.showSoldOut!==false||p.variants.some(v=>v.stock>0));});
 const featured=browsing?railSource:featuredRail(catalog,railSource,8);
 const showRail=featured.length>0;
 const showLookbook=showEditorial&&!query&&!category;
 // A changed private image must remount preview resolution rather than reuse a revoked blob URL.
 const railKey=JSON.stringify(featured.map(p=>[p.id,...(preview?[...productPhotoSources(p),p.rail_views]:[])]));
 return <div className={demo?"pm-store pm-norte-store":"pm-store"} style={style} data-button-style={theme.buttonStyle} data-radius={theme.radius}>
 {settings?.announcement&&<div className="pm-announcement">{settings.announcement}</div>}
 <StudioHeader name={theme.name} logo={theme.logo} count={cartCount} onBag={purchase.showAddButton?onOpenBag:undefined} home={home} collectionId={id} editorial={showLookbook} railVisible={showRail&&!preview} detail={Boolean(product)} preview={preview} demo={demo} portalStyle={style}/>
 {product?<Detail key={product.id} {...purchaseProps} product={product} portalStyle={style} onBack={home}/>:<main className="pm-main">
 {showRail&&<ProductRail key={railKey} {...purchaseProps} products={featured} heading={category?(catalog.subcategories?.find(s=>subcategoryKey(s.id)===category)?.name||category):query.trim()?"Resultado da busca":theme.headline||theme.segment||"Coleção"} collectionId={id} preview={preview} portalStyle={style}/>}
 {showLookbook&&<NorteManifesto collectionId={id}/>}
 {sections.includes("banner")&&!query&&!category&&(banners[0]||mobile[0])&&<div className="pm-campaign"><div className="pm-desktop-banner"><ProductImage src={banners[0]} alt="Banner da coleção" eager/></div><div className="pm-mobile-banner"><ProductImage src={mobile[0]||banners[0]} alt="Banner da coleção" eager/></div></div>}
 <section className="pm-products" id={id}><div className="pm-list-head"><div>{demo&&<p className="pm-sf-label pm-norte-collection-label">Guarda-roupa essencial</p>}<h2>{category?catalog.subcategories?.find(s=>subcategoryKey(s.id)===category)?.name||category:demo?"A coleção":"Todas as peças"}</h2></div>{settings?.showSearch!==false&&<label className="pm-search"><Search size={19}/><input aria-label="Buscar produtos" placeholder="Buscar peças" value={query} onChange={e=>setQuery(e.target.value)}/></label>}</div>
 {sections.includes("categories")&&settings?.showCategories!==false&&<nav className="pm-categories" aria-label="Categorias"><button type="button" aria-pressed={!category&&!browseAll} onClick={()=>choose("")}>Início</button><button type="button" aria-pressed={!category&&browseAll} onClick={()=>choose("",true)}>Todos</button>{orderedCategories(categories,premiumCuration(theme).categoryOrder).map(name=><button type="button" key={name} aria-pressed={category===name} onClick={()=>choose(name)}>{name}</button>)}{catalog.subcategories?.filter(s=>s.category===category||subcategoryKey(s.id)===category).map(s=><button type="button" key={s.id} aria-pressed={category===subcategoryKey(s.id)} onClick={()=>choose(subcategoryKey(s.id))}>{s.name}</button>)}</nav>}
 {sections.includes("products")&&<><div className="pm-grid">{results.map(p=><Reveal as="article" className="pm-card" key={p.id}>{preview?<button type="button" className="pm-card-photo" onClick={()=>open(p.id)} aria-label={p.name}><ProductImage sources={productPhotoSources(p)} alt={p.name}/></button>:<Link className="pm-card-photo" to="/loja/$slug/produto/$product" params={{slug,product:p.id}}><ProductImage sources={productPhotoSources(p)} alt={p.name}/></Link>}<div className="pm-card-caption">{demo&&<p className="pm-sf-label">{p.category}{p.name==="Camiseta Heavyweight"?" · "+p.variants[0]?.attributes?.Cor:""}</p>}<button className="pm-product-name" type="button" onClick={()=>open(p.id)}>{p.name}</button><Price product={p} settings={pricing}/></div></Reveal>)}</div>{!results.length&&!listing?.loading&&<p>{query||category?"Nenhuma peça encontrada.":"Esta coleção ainda não possui produtos disponíveis."}</p>}{listing?.loading&&<p role="status">Buscando peças…</p>}{listing?.failed&&<button type="button" onClick={listing.retry}>Tentar novamente</button>}{listing?.hasMore&&<button className="pm-more" type="button" disabled={listing.loading} onClick={listing.loadMore}>Ver mais peças</button>}</>}
 </section>{showLookbook&&<NorteLookbook open={open}/>}</main>}
 {showLookbook&&!product?<NorteFooter collectionId={id}/>:<MenswearFooter catalog={catalog}/>}
 </div>;
}


