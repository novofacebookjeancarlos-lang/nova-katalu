import * as React from "react";
import type {Product} from "../../../../lib/catalog";
import {ArrowUpRight} from "lucide-react";
import {ProductAvailability} from "./product-availability";
import type {StorefrontSettings} from "../../config/defaults";
import {usePrivatePreviewState} from "../../../security-foundation/private-preview-state";
import {ClothingRailHero,type RailGarment,type RailCaptionContext} from "./stillform/product-rail-gallery";
import {railMedia} from "./rail-media";
import {Price,garment,PurchasePanel,type PurchaseProps} from "./detail";

// Original RailHero viewport scaling and studio backdrop.
function useRailHeight() {
  const pick = () => {
    // Reserve the header, category navigation and compact product strip before sizing the clothes.
    const reserved = window.innerWidth < 768 ? 365 : window.innerWidth < 1080 ? 320 : 270;
    return Math.round(Math.min(500, Math.max(160, (window.innerHeight - reserved) / 1.13)));
  };
  const [height, setHeight] = React.useState(340);
  React.useEffect(() => {
    const onResize = () => setHeight(pick());
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return height;
}
const GRAIN = `url("data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.9 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")}")`;
function StudioLight(){
 return <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
  <div className="absolute inset-0" style={{background:"linear-gradient(100deg, rgb(255 255 255 / 0.55), rgb(255 255 255 / 0) 46%), radial-gradient(70% 55% at 72% 8%, rgb(255 255 255 / 0.3), transparent 70%), linear-gradient(to bottom, transparent 70%, rgb(70 55 40 / 0.07))"}}/>
  <div className="absolute inset-0 opacity-[0.07] mix-blend-multiply" style={{backgroundImage:GRAIN}}/>
 </div>;
}

type PreviewResolution={image?:string;sideImage?:string;backImage?:string};
function ResolvePreview({product,report}:{product:Product;report:(id:string,images:PreviewResolution)=>void}){
 const media=railMedia(product);
 const front=usePrivatePreviewState(media.front),side=usePrivatePreviewState(media.side),back=usePrivatePreviewState(media.back);
 React.useEffect(()=>{
  if(front.state==="loading"||side.state==="loading"||back.state==="loading")return;
  report(product.id,{image:front.url,sideImage:side.url,backImage:back.url});
 },[product.id,front.state,front.url,side.state,side.url,back.state,back.url,report]);
 return null;
}
function useCoarsePointer(){
 const [coarse,setCoarse]=React.useState(false);
 React.useEffect(()=>setCoarse(window.matchMedia("(hover: none)").matches),[]);
 return coarse;
}
function Caption({item,context,product,pricing,collectionId,coarse}:{item:RailGarment|null;context:RailCaptionContext;product?:Product;pricing?:StorefrontSettings;collectionId:string;coarse:boolean}){
 if(!item||!product||context.index===null)return <div className="pm-sf-caption pm-sf-enter">
  <p className="text-[14px] leading-relaxed text-muted-foreground">{coarse?"Deslize pela arara e toque em uma peça para aproximá-la.":"Passe o cursor pela arara. Clique em uma peça para retirá-la."}</p>
  <a href={"#"+collectionId} className="pm-sf-label pm-sf-link self-start py-1">Ver todas as peças</a>
 </div>;
 return <div key={item.id} className="pm-sf-caption pm-rail-card pm-sf-enter">
  <div className="pm-rail-card-identity">
   <div className="pm-rail-card-meta">{product.category&&<p className="pm-card-category">{product.category}</p>}<p className="pm-rail-position" aria-label={`Peça ${context.index+1} de ${context.total}`}>{String(context.index+1).padStart(2,"0")} / {String(context.total).padStart(2,"0")}</p></div>
   <p className="pm-rail-card-name">{item.name}</p>
  </div>
  <div className="pm-rail-card-price"><Price product={product} settings={pricing}/></div>
  <div className="pm-rail-card-options"><ProductAvailability product={product}/></div>
  <button type="button" onClick={context.open} className="pm-sf-action pm-rail-card-action">Retirar da arara<ArrowUpRight size={19} aria-hidden="true"/></button>
 </div>;
}
export function ProductRail({products,heading,collectionId,preview,portalStyle,categoryMenu,onProductOpen,quickSwap,...purchase}:Omit<PurchaseProps,"product">&{products:Product[];heading:string;collectionId:string;preview?:boolean;portalStyle:React.CSSProperties;categoryMenu?:React.ReactNode;onProductOpen?:(product:string)=>void;quickSwap?:boolean}){
 const maxHeight=useRailHeight(),coarse=useCoarsePointer();
 const {pricing,demo}=purchase;
 const [resolved,setResolved]=React.useState<Record<string,PreviewResolution>>({});
 const report=React.useCallback((id:string,images:PreviewResolution)=>setResolved(old=>({...old,[id]:images})),[]);
 const items=React.useMemo(()=>products.map(product=>({...garment(product),...(demo&&product.name==="Camiseta Heavyweight"?{name:product.name+" — "+product.variants[0]?.attributes?.Cor}:{}),...(preview?resolved[product.id]:{})})).filter(item=>Boolean(item.image)),[products,preview,resolved,demo]);
 const byId=React.useMemo(()=>new Map(products.map(p=>[p.id,p])),[products]);
 const pending=preview&&products.some(p=>!resolved[p.id]);
 const allAngles=items.length>0&&items.every(p=>p.hangerIncluded);
 return <>
  {preview&&products.map(product=><ResolvePreview key={product.id} product={product} report={report}/>)}
  {(pending||items.length===0)&&categoryMenu}
  {!pending&&items.length>0&&<ClothingRailHero
   id="rail" items={items} hanger={allAngles?"none":"wood"} heading={heading} aria-label="Arara de roupas"
   maxHeight={maxHeight} autoplay={false} quickSwap={quickSwap} onSelectProduct={onProductOpen?index=>{const item=items[index];if(item)onProductOpen(item.id);}:undefined} labels={{front:"Frente",back:"Costas",close:"Voltar à arara",show:"Mostrar"}}
   portalStyle={portalStyle} className="pm-stillform pm-rail-hero"
   backdrop={<StudioLight/>}
   header={<>{categoryMenu}</>}
   aside={<h1 className="pm-sf-heading pm-sf-wide order-last text-balance font-extralight leading-[0.95] tracking-[-0.035em] md:order-none">{heading}</h1>}
   footerClassName="pm-rail-footer"
   renderCaption={(item,context)=><Caption item={item} context={context} product={item?byId.get(item.id):undefined} pricing={pricing} collectionId={collectionId} coarse={coarse}/>}
   renderDetail={(item,context)=>{const p=byId.get(item.id);return p?<PurchasePanel key={p.id} {...purchase} product={p} context={context} fromRail/>:null;}}
  />}
 </>;
}

