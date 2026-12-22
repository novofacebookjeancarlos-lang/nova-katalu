import * as React from "react";
import type {Product} from "../../../../lib/catalog";
import type {StorefrontSettings} from "../../config/defaults";
import {publicMediaPath} from "../../../security-foundation/private-preview-path";
import {usePrivatePreviewState} from "../../../security-foundation/private-preview-state";
import {ClothingRailHero,type RailGarment,type RailCaptionContext,type RailDetailContext} from "./stillform/product-rail-gallery";
import {railMedia} from "./rail-media";
import {Price} from "./detail";

// Original RailHero viewport scaling and studio backdrop.
function useRailHeight() {
  const pick = () => Math.round(Math.min(540, Math.max(300, window.innerHeight * 0.52)));
  const [height, setHeight] = React.useState(440);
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

function garment(product:Product):RailGarment{
 const media=railMedia(product);
 return {id:product.id,name:product.name,description:product.description,image:media.front?publicMediaPath(media.front):undefined,sideImage:media.side?publicMediaPath(media.side):undefined,backImage:media.back?publicMediaPath(media.back):undefined};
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
 return <div key={item.id} className="pm-sf-caption pm-sf-enter">
  <div className="flex items-baseline justify-between gap-4"><p className="pm-sf-label text-muted-foreground">{String(context.index+1).padStart(2,"0")} / {String(context.total).padStart(2,"0")}</p><Price product={product} settings={pricing}/></div>
  <p className="text-[17px] font-medium leading-snug">{product.name}</p>
  {product.description&&<p className="text-[13px] leading-relaxed text-muted-foreground">{product.description}</p>}
  <button type="button" onClick={context.open} className="pm-sf-action">Retirar da arara</button>
 </div>;
}
function Inspect({item,context,product,pricing,open}:{item:RailGarment;context:RailDetailContext;product:Product;pricing?:StorefrontSettings;open:(id:string)=>void}){
 return <div className="pm-sf-inspect mx-auto flex w-full max-w-sm flex-col gap-5 text-left md:mx-0 md:gap-6">
   <div className="flex flex-col gap-2 md:gap-3">
    <p className="pm-sf-label text-muted-foreground">Na arara · {context.index+1} de {context.total}</p>
    <div className="flex flex-wrap items-baseline justify-between gap-4"><h3 id={context.titleId} className="pm-sf-wide text-[1.6rem] font-extralight leading-[1.1] tracking-[-0.01em] md:text-[1.9rem]">{product.name}</h3><Price product={product} settings={pricing}/></div>
   </div>
   {product.description&&<p className="text-[14px] leading-relaxed text-muted-foreground">{product.description}</p>}
   {context.hasBack&&item.backImage&&<div role="group" aria-label="Vistas da peça" className="flex gap-6 pm-sf-views">
     {(["front","back"] as const).map(face=><button key={face} type="button" aria-pressed={context.side===face} onClick={()=>context.turnTo(face)} className="pm-sf-label">{face==="front"?"Frente":"Costas"}</button>)}
   </div>}
   <button type="button" className="pm-sf-action" onClick={()=>open(product.id)}>Ver detalhes e tamanhos</button>
 </div>;
}

export function ProductRail({products,pricing,open,heading,collectionId,preview,demo,portalStyle}:{products:Product[];pricing?:StorefrontSettings;open:(id:string)=>void;heading:string;collectionId:string;preview?:boolean;demo?:boolean;portalStyle:React.CSSProperties}){
 const maxHeight=useRailHeight(),coarse=useCoarsePointer();
 const [resolved,setResolved]=React.useState<Record<string,PreviewResolution>>({});
 const report=React.useCallback((id:string,images:PreviewResolution)=>setResolved(old=>({...old,[id]:images})),[]);
 const items=React.useMemo(()=>products.map(product=>({...garment(product),...(preview?resolved[product.id]:{})})).filter(item=>Boolean(item.image)),[products,preview,resolved]);
 const byId=React.useMemo(()=>new Map(products.map(p=>[p.id,p])),[products]);
 const pending=preview&&products.some(p=>!resolved[p.id]);
 const allAngles=items.length>0&&items.every(p=>p.sideImage&&p.backImage);
 return <>
  {preview&&products.map(product=><ResolvePreview key={product.id} product={product} report={report}/>)}
  {!pending&&items.length>0&&<ClothingRailHero
   id="rail" items={items} hanger={allAngles?"none":"wood"} heading={heading} aria-label="Arara de roupas"
   maxHeight={maxHeight} autoplay={false} labels={{front:"Frente",back:"Costas",close:"Voltar à arara",show:"Mostrar"}}
   portalStyle={portalStyle} className="pm-stillform flex flex-col md:min-h-[calc(100svh-65px)] md:justify-center"
   backdrop={<StudioLight/>}
   header={<div className="relative z-10 mx-auto flex w-full max-w-[1600px] items-baseline justify-between gap-6 px-4 pt-6 sm:px-6 lg:px-10"><p className="pm-sf-label">{demo?"Coleção 01 · Essenciais":heading}</p><p className="pm-sf-label hidden text-muted-foreground sm:block">{String(items.length).padStart(2,"0")} peças na arara</p></div>}
   aside={<h1 className="pm-sf-heading pm-sf-wide order-last text-balance font-extralight leading-[0.95] tracking-[-0.035em] md:order-none">{heading}</h1>}
   footerClassName="relative z-10 mx-auto grid w-full max-w-[1600px] items-end gap-x-10 gap-y-8 px-4 pb-10 pt-2 sm:px-6 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:pb-12 lg:px-10"
   renderCaption={(item,context)=><Caption item={item} context={context} product={item?byId.get(item.id):undefined} pricing={pricing} collectionId={collectionId} coarse={coarse}/>}
   renderDetail={(item,context)=>{const p=byId.get(item.id);return p?<Inspect item={item} context={context} product={p} pricing={pricing} open={open}/>:null;}}
  />}
 </>;
}
