import {Activity,useId,useMemo,useRef,useState,type CSSProperties} from "react";
import {useNavigate,useRouter,useRouterState} from "@tanstack/react-router";
import {Search} from "lucide-react";
import type {StorefrontProps} from "../../shared/contracts";
import {categoryFromSearch} from "../../../../lib/host-routing";
import {usePublicCatalogListing} from "../../shared/use-public-catalog-listing";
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
import {ProductCard} from "./product-card";
import {NorteManifesto,NorteLookbook,NorteFooter} from "./demo-editorial";
import {StudioHeader} from "./stillform/header";
import {Detail} from "./detail";
import {MenswearFooter} from "./footer";
import "./storefront.css";
import "./norte.css";
export function PremiumMenswear({catalog,productId,onAdd,onAddMany,onOpenBag,cartCount=0,preview,listing}:StorefrontProps){
 const {theme,slug}=catalog,navigate=useNavigate(),router=useRouter(),id=useId();
 const demo=catalog.id==="demo"&&slug==="~premium-masculino";
 const showEditorial=demo&&!preview;
 const [localQuery,setLocalQuery]=useState(""),[previewProduct,setPreviewProduct]=useState<string>(),[browseAll,setBrowseAll]=useState(false);
 const routeCategory=useRouterState({select:state=>categoryFromSearch(state.location.search.categoria)});
 const [localCategory,setLocalCategory]=useState(preview?"":routeCategory);
 const category=listing?.category??localCategory,setCategory=listing?.setCategory??setLocalCategory;
 const [railCategory,setRailCategory]=useState(preview?"":routeCategory),[railAll,setRailAll]=useState(false),[railInteracted,setRailInteracted]=useState(false);
 const railInitial=listing?.railSource?.initial??catalog;
 const waitingForCollection=Boolean(listing?.railSource?.initial.requestedProduct);
 const railWindow=usePublicCatalogListing(railInitial,railCategory,listing?.railSource?.category??"",Boolean(preview)||waitingForCollection,true);
 const railResults=useMemo(()=>resolveStorefront(railWindow.listing,"",railCategory).results,[railWindow.listing,railCategory]);
 const query=listing?.query??localQuery,setQuery=listing?.setQuery??setLocalQuery;
 const collection=listing?.collection;
 const displayCatalog=collection?{...catalog,products:collection.products,categories:collection.categories,subcategories:collection.subcategories}:catalog;
 const {settings,purchase,products,results,categories,columns}=resolveStorefront(displayCatalog,listing?"":query,category);
 const [dismissedProduct,setDismissedProduct]=useState<string>();
 if(dismissedProduct&&dismissedProduct!==productId)setDismissedProduct(undefined);
 const product=(preview?products:catalog.products).find(p=>p.id===(preview?previewProduct:productId===dismissedProduct?undefined:productId)
   &&(settings?.showSoldOut!==false||p.variants.some(v=>v.stock>0)));
 const pricing=purchase.showPrice?{...settings,pixPercent:catalog.sales_mode==="storefront"?undefined:settings?.pixPercent}:undefined;
 const colors=readableAccent(theme.accent),font=typePair(theme.font);
 const purchaseProps={catalog,pricing,phone:purchase.showWhatsappButton&&!preview?theme.whatsapp:undefined,onAdd:purchase.showAddButton?onAdd:undefined,onAddMany:purchase.showAddButton?onAddMany:undefined,demo};
 const style={"--pm-accent":colors.bg,"--pm-on-accent":colors.fg,"--pm-columns":columns,"--pm-font":font.body,"--pm-heading":font.heading,...storefrontPaletteStyle(theme.palette)} as CSSProperties;
 const openedHere=useRef<string|undefined>(undefined);
 function open(product:string){if(preview)setPreviewProduct(product);else{setDismissedProduct(undefined);setRailInteracted(true);openedHere.current=product;void navigate({to:"/loja/$slug/produto/$product",params:{slug,product},resetScroll:false});}}
 function home(){if(productId)setRailInteracted(true);setBrowseAll(false);setRailAll(false);setRailCategory("");setQuery("");setCategory("");if(preview)setPreviewProduct(undefined);else if(productId||routeCategory)void navigate({to:"/loja/$slug",params:{slug}});}
 function back(){if(!preview){setRailInteracted(true);if(!waitingForCollection)setDismissedProduct(productId);}if(preview)setPreviewProduct(undefined);else if(openedHere.current===productId&&router.history.canGoBack()){openedHere.current=undefined;router.history.back();}else void navigate({to:"/loja/$slug",params:{slug},replace:true,resetScroll:false});}
 function choose(name:string,all=false){setPreviewProduct(undefined);setBrowseAll(all);setQuery("");setCategory(name);}
 function chooseRail(name:string,all=false){setRailInteracted(true);setRailAll(all);setRailCategory(name);}
 const sections=theme.settingsByLayout?.["premium-masculino"]?.sections??["banner","categories","products"];
 const showCategories=sections.includes("categories")&&settings?.showCategories!==false;
 function categoryMenu(placement:"rail"|"collection"){
  if(!showCategories)return null;
  const selectedCategory=placement==="rail"?railCategory:category;
  const selectedAll=placement==="rail"?railAll:browseAll;
  const select=placement==="rail"?chooseRail:choose;
  const menuItems=[
  {key:"home",label:"Início",value:"",all:false,selected:!selectedCategory&&!selectedAll},
  {key:"all",label:"Todos",value:"",all:true,selected:!selectedCategory&&selectedAll},
  ...orderedCategories(categories,premiumCuration(theme).categoryOrder).map(name=>({key:"category:"+name,label:name,value:name,all:false,selected:selectedCategory===name})),
  ...(catalog.subcategories??[]).filter(sub=>sub.category===selectedCategory||subcategoryKey(sub.id)===selectedCategory).map(sub=>({key:"sub:"+sub.id,label:sub.name,value:subcategoryKey(sub.id),all:false,selected:selectedCategory===subcategoryKey(sub.id)})),
 ];
  return <nav className={placement==="rail"?"pm-rail-categories":"pm-categories"} aria-label={placement==="rail"?"Categorias da arara":"Categorias"}>{menuItems.map(item=><button type="button" key={item.key} aria-pressed={item.selected} onClick={()=>select(item.value,item.all)}>{item.label}</button>)}</nav>;
 }
 const banners=getLayoutBanners(theme,"desktop"),mobile=getLayoutBanners(theme,"mobile");
 // Filter first, then cap the physical rail; the catalog grid still shows all products.
 const browsing=Boolean(railCategory||railAll);
 const curated=railWindow.listing.premiumHomeProducts??railInitial.premiumHomeProducts;
 const homeSource=curated?.length?curated:railResults;
 const visibleSoldOut=settings?.showSoldOut!==false;
 const featured=useMemo(()=>{
  const source=(browsing?railResults:homeSource).filter(p=>{const front=productPhotoSources(p)[0];return Boolean(front&&(preview||publicMediaPath(front)))&&(visibleSoldOut||p.variants.some(v=>v.stock>0));});
  return browsing?source:featuredRail(railInitial,source,8);
 },[browsing,railResults,homeSource,preview,visibleSoldOut,railInitial]);
 const showRail=!waitingForCollection&&featured.length>0;
 const showLookbook=showEditorial&&!query&&!category;
 // A changed private image must remount preview resolution rather than reuse a revoked blob URL.
 const railKey=JSON.stringify(featured.map(p=>[p.id,...(preview?[...productPhotoSources(p),p.rail_views]:[])]));
 return <div className={demo?"pm-store pm-norte-store":"pm-store"} style={style} data-button-style={theme.buttonStyle} data-radius={theme.radius}>
 {settings?.announcement&&<div className="pm-announcement">{settings.announcement}</div>}
 <StudioHeader name={theme.name} logo={theme.logo} count={cartCount} onBag={purchase.showAddButton?onOpenBag:undefined} home={home} collectionId={id} editorial={showLookbook} railVisible={showRail&&!preview} detail={Boolean(product)} preview={preview} demo={demo} portalStyle={style}/>
 {product&&<Detail key={product.id} {...purchaseProps} product={product} portalStyle={style} onBack={back}/>}
 {/* Keep the public collection's DOM and image decode state alive behind the product route. */}
 {(!preview||!product)&&<Activity mode={product?"hidden":"visible"}><main className="pm-main">
 {showRail?<ProductRail key={railKey} {...purchaseProps} products={featured} heading={railCategory?(catalog.subcategories?.find(s=>subcategoryKey(s.id)===railCategory)?.name||railCategory):theme.headline||theme.segment||"Coleção"} collectionId={id} preview={preview} portalStyle={style} categoryMenu={categoryMenu("rail")} quickSwap={railInteracted} onProductOpen={preview?undefined:open}/>:<>{categoryMenu("rail")}{(railWindow.loading||waitingForCollection&&listing?.loading)&&<p role="status" className="pm-sf-label">Buscando peças…</p>}{(railWindow.failed||waitingForCollection&&listing?.failed)&&<button type="button" onClick={waitingForCollection?listing?.retry:railWindow.retry}>Tentar novamente</button>}{railCategory&&!waitingForCollection&&!railWindow.loading&&!railWindow.failed&&<p role="status" className="pm-sf-label">Nenhuma peça disponível na arara.</p>}</>}
 {showLookbook&&<NorteManifesto collectionId={id}/>}
 {sections.includes("banner")&&!query&&!category&&(banners[0]||mobile[0])&&<div className="pm-campaign"><div className="pm-desktop-banner"><ProductImage src={banners[0]} alt="Banner da coleção" eager/></div><div className="pm-mobile-banner"><ProductImage src={mobile[0]||banners[0]} alt="Banner da coleção" eager/></div></div>}
 <section className="pm-products" id={id}><div className="pm-list-head"><div>{demo&&<p className="pm-sf-label pm-norte-collection-label">Guarda-roupa essencial</p>}<h2>{category?catalog.subcategories?.find(s=>subcategoryKey(s.id)===category)?.name||category:demo?"A coleção":"Todas as peças"}</h2></div>{settings?.showSearch!==false&&<label className="pm-search"><Search size={19}/><input aria-label="Buscar produtos" placeholder="Buscar peças" value={query} onChange={e=>setQuery(e.target.value)}/></label>}</div>
  {categoryMenu("collection")}
 {sections.includes("products")&&<><div className="pm-grid">{results.map(p=><ProductCard key={p.id} product={p} slug={slug} pricing={pricing} preview={preview} demo={demo} onOpen={()=>open(p.id)}/>)}</div>{!results.length&&!listing?.loading&&<p>{query||category?"Nenhuma peça encontrada.":"Esta coleção ainda não possui produtos disponíveis."}</p>}{listing?.loading&&<p role="status">Buscando peças…</p>}{listing?.failed&&<button type="button" onClick={listing.retry}>Tentar novamente</button>}{listing?.hasMore&&<button className="pm-more" type="button" disabled={listing.loading} onClick={listing.loadMore}>Ver mais peças</button>}</>}
 </section>{showLookbook&&<NorteLookbook open={open}/>}</main></Activity>}
 {showLookbook&&!product?<NorteFooter collectionId={id}/>:<MenswearFooter catalog={catalog}/>}
 </div>;
}


