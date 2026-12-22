import {AnimatePresence} from "motion/react";
import {useCallback,useEffect,useRef,useState,type CSSProperties} from "react";
import {useNavigate,useRouterState} from "@tanstack/react-router";
import type {StorefrontProps} from "../../shared/contracts";
import {resolveStorefront} from "../../config/resolve";
import {storefrontPaletteStyle} from "../../config/palette";
import {useStorefrontCategory} from "../../shared/category-navigation";
import {subcategoryKey} from "../../shared/subcategory-key";
import {getLayoutBanners} from "../../config/banners";
import {usePrivatePreviewSrc} from "../../../security-foundation/private-preview-state";
import {typePair} from "../../config/identity";
import {readableAccent} from "../../../../lib/catalog";
import {Rack,type RackHandle} from "./components/Rack";
import {DetailView} from "./components/DetailView";
import {Marquee} from "./components/Marquee";
import {MenuDrawer} from "./components/MenuDrawer";
import {StudioBackdrop} from "./components/StudioBackdrop";
import {TopBar} from "./components/TopBar";
import {PurchaseDrawer} from "./components/PurchaseDrawer";
import {SvgDefs} from "./garment/SvgDefs";
import {useViewport} from "./hooks/useViewport";
import {rackLayout} from "./lib/layout";
import {showroomProduct} from "./catalog-adapter";
import type {Product} from "./data/products";
import "./showroom.css";

export function PremiumShowroom(props:StorefrontProps){
 const {catalog,productId,preview,listing}=props;
 const [localQuery,setLocalQuery]=useState("");
 const [category,selectCategory]=useStorefrontCategory(catalog.slug,preview);
 const query=listing?.query??localQuery;
 const view=resolveStorefront(catalog,listing?"":query,category);
 const products=productId?view.products:view.results;
 return <ShowroomStage {...props} products={products} view={view} query={query} setQuery={listing?.setQuery??setLocalQuery} category={category} selectCategory={selectCategory}/>;
}
type StageProps=StorefrontProps&{products:StorefrontProps["catalog"]["products"];view:ReturnType<typeof resolveStorefront>;query:string;setQuery:(value:string)=>void;category:string;selectCategory:(value:string)=>void};
function ShowroomStage({catalog,productId,preview,listing,cartCount=0,onOpenBag,onAdd,onAddMany,products,view,query,setQuery,category,selectCategory}:StageProps){
 const stage=useRef<HTMLDivElement>(null),rack=useRef<RackHandle>(null);
 const viewport=useViewport(stage);
 // The football demo opts in; existing merchant storefronts keep their approved appearance.
 const photographic=catalog.slug==="~futebol";
 const L=rackLayout(viewport.w,viewport.h,photographic);
 const navigate=useNavigate(),requested=useRouterState({select:s=>s.location.searchStr});
 const [openId,setOpenId]=useState(productId),[drawer,setDrawer]=useState<string>(),[menu,setMenu]=useState(false);
 useEffect(()=>{setOpenId(productId);setDrawer(undefined);},[productId]);
 const [colors,setColors]=useState<Record<string,string>>({});
 const {settings,purchase,categories}=view;
 const adapted=products.map(p=>showroomProduct(p,purchase.showPrice));
 const index=adapted.findIndex(p=>p.id===openId),detail=index>=0?index:null;
 const drawerProduct=products.find(p=>p.id===drawer),art=adapted.find(p=>p.id===drawer);
 const colorOf=useCallback((p:Product)=>p.colors.find(c=>c.id===colors[p.id])??p.colors[0]!,[colors]);
 const setColor=(id:string,color:string)=>setColors(m=>({...m,[id]:color}));
 const closeDetail=()=>{setOpenId(undefined);if(productId&&!preview)void navigate({to:"/loja/$slug",params:{slug:catalog.slug}});};
 const closeMenu=()=>setMenu(false);
 const openBag=purchase.showBag&&onOpenBag?()=>{setMenu(false);setDrawer(undefined);onOpenBag();}:undefined;
 const accent=readableAccent(catalog.theme.accent);
 const font=typePair(catalog.theme.font);
 const style={"--sr-font":catalog.id==="demo"?"Inter":font.body,"--sr-neon":catalog.theme.palette?.primary??accent.bg,"--shop-on-primary":accent.fg,...storefrontPaletteStyle(catalog.theme.palette)} as CSSProperties;
 const pricing=purchase.showPrice?{...settings,pixPercent:catalog.sales_mode==="storefront"?undefined:settings?.pixPercent}:undefined;
 const banner=usePrivatePreviewSrc(getLayoutBanners(catalog.theme,"desktop")[0]);
 const mobileBanner=usePrivatePreviewSrc(getLayoutBanners(catalog.theme,"mobile")[0]);
 const choose=(name:string)=>{selectCategory(name);setOpenId(undefined);};
 return <div className="sr-stage" data-hydrated={viewport.ready} data-photo-rack={photographic||undefined} data-photo-compact={photographic&&viewport.w<900||undefined} data-preview={preview||undefined} data-button-style={catalog.theme.buttonStyle} data-radius={catalog.theme.radius} style={style} ref={stage}>
  <SvgDefs/><StudioBackdrop floorY={L.floorY} photographic={photographic}/>
  <main><h1 className="sr-only">{catalog.theme.name} — coleção</h1>
   {adapted.length?<Rack photographic={photographic} key={JSON.stringify([...(photographic?[viewport.ready?"measured":"initial"]:[]),...adapted.map(p=>p.id)])} ref={rack} products={adapted} colorOf={colorOf} openIndex={detail} viewport={viewport} onOpen={i=>setOpenId(adapted[i]?.id)} onAvailability={i=>setDrawer(adapted[i]?.id)}/>:<p className="absolute inset-0 grid place-items-center">{listing?.loading?"Buscando peças…":"Nenhuma peça disponível."}</p>}
   <AnimatePresence>{detail!==null&&<DetailView photographic={photographic} key="detail" products={adapted} index={detail} color={colorOf(adapted[detail]!)} viewport={viewport} covered={!!drawer||menu} onSelectColor={id=>setColor(adapted[detail]!.id,id)} onNavigate={i=>setOpenId(adapted[i]?.id)} onClose={closeDetail} onAvailability={()=>setDrawer(adapted[detail]!.id)}/>}</AnimatePresence>
  </main>
  <TopBar name={catalog.theme.name} logo={catalog.theme.logo} cartCount={cartCount} menuOpen={menu} inDetail={detail!==null} onMenu={()=>setMenu(true)} onLogo={()=>detail!==null?closeDetail():rack.current?.go(0)} onCart={openBag}/>
  <Marquee items={[catalog.theme.name,...[settings?.announcement,catalog.theme.headline,catalog.theme.segment].filter((v):v is string=>!!v)]}/>
  <MenuDrawer open={menu} products={adapted} activeIndex={detail} cartCount={cartCount} name={catalog.theme.name} onJump={i=>{setMenu(false);if(detail!==null)setOpenId(adapted[i]?.id);else rack.current?.go(i);}} onBag={openBag} onClose={closeMenu}>
   <div className="sr-menu-controls">
    {(banner||mobileBanner)&&<picture>{mobileBanner&&<source media="(max-width:767px)" srcSet={mobileBanner}/>}<img src={banner||mobileBanner} alt="Banner da coleção"/></picture>}
    {settings?.showSearch!==false&&<input aria-label="Buscar peças" placeholder="Buscar peças" value={query} onChange={e=>setQuery(e.target.value)}/>}
    {settings?.showCategories!==false&&<select aria-label="Categoria" value={category} onChange={e=>choose(e.target.value)}><option value="">Todas as categorias</option>{categories.map(c=><option key={c}>{c}</option>)}{catalog.subcategories?.map(s=><option value={subcategoryKey(s.id)} key={s.id}>{s.category} — {s.name}</option>)}</select>}
    {listing?.hasMore&&<button type="button" disabled={listing.loading} onClick={listing.loadMore}>Carregar mais peças</button>}
    {listing?.failed&&<button type="button" onClick={listing.retry}>Tentar novamente</button>}
   </div>
  </MenuDrawer>
  <AnimatePresence>{drawerProduct&&art&&<PurchaseDrawer key={drawerProduct.id} product={drawerProduct} art={art} color={colorOf(art)} catalog={catalog} pricing={pricing} requested={requested} phone={purchase.showWhatsappButton&&!preview?catalog.theme.whatsapp:undefined} onAdd={purchase.showAddButton?onAdd:undefined} onAddMany={purchase.showAddButton?onAddMany:undefined} onClose={()=>setDrawer(undefined)} onColor={id=>setColor(art.id,id)}/>}</AnimatePresence>
 </div>;
}
