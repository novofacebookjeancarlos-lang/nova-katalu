import {AnimatePresence,motion,useReducedMotion} from "motion/react";
import { ChevronLeft,ChevronRight } from "lucide-react";
import { useState,type CSSProperties } from "react";
import type { Catalog,Product } from "../../../../lib/catalog";
import { readableAccent } from "../../../../lib/catalog";
import { money } from "../../../../lib/brand";
import { ResilientImage } from "../../shared/resilient-image";
import { getDisplayPrice } from "../../shared/display-price";
import { getLayoutBanners } from "../../config/banners";
import { usePrivatePreviewSrc } from "../../../security-foundation/private-preview-state";

type HeroProps={catalog:Catalog;items:Product[];showPrice:boolean;onOpen:(id:string)=>void};
/** Adapted from alagappan567/perfume Hero (slide direction, changing color,
 * circular backdrop and split bottle/scene composition). Catalogue owns all text and product data. */
const demoColors:Record<string,string>={"ruby-passion":"#6e0f1c","oud-wood":"#2e1c12","lavender-blossom":"#756bc4","blue-wave":"#123f5e"};
const demoSwatches:Record<string,string>={"rosewood":"#ab5e66","cherry-veil":"#a32137","nude-muse":"#ba8b79"};
function useSelection(items:Product[]){
 const [active,setActive]=useState<string>(),[direction,setDirection]=useState(1);
 const index=Math.max(0,items.findIndex(p=>p.id===active));
 function select(i:number,dir?:number){const next=(i+items.length)%items.length;setDirection(dir??(next>index?1:-1));setActive(items[next]?.id);}
 return {item:items[index],index,direction,select};
}
function Price({item,showPrice}:{item:Product;showPrice:boolean}){const amount=getDisplayPrice(item);return showPrice&&amount!=null?<strong>{money(amount)}</strong>:null;}
function Campaign({catalog}:{catalog:Catalog}){
 const desktop=usePrivatePreviewSrc(getLayoutBanners(catalog.theme,"desktop")[0]);
 const mobile=usePrivatePreviewSrc(getLayoutBanners(catalog.theme,"mobile")[0]);
 return desktop||mobile?<picture className="beauty-campaign">{mobile&&<source media="(max-width: 650px)" srcSet={mobile}/>}<img src={desktop||mobile} alt={catalog.theme.headline||catalog.theme.name}/></picture>:null;
}
export function PerfumeHero({catalog,items,onOpen,showPrice}:HeroProps){
 const {item,index,direction,select}=useSelection(items),reduce=useReducedMotion();
 const color=readableAccent(catalog.id==="demo"&&item?demoColors[item.id]:catalog.theme.palette?.primary??catalog.theme.accent);
 const style={"--beauty-hero-bg":color.bg,"--beauty-hero-ink":color.fg} as CSSProperties;
 if(!item)return <Campaign catalog={catalog}/>;
 const variants={enter:(dir:number)=>({x:dir>0?"100%":"-100%",opacity:0}),center:{x:0,opacity:1},exit:(dir:number)=>({x:dir>0?"-100%":"100%",opacity:0})};
 return <section className="beauty-perfume-hero" style={style} aria-label="Fragrâncias em destaque">
  <div className="beauty-perfume-circle left"/><div className="beauty-perfume-circle right"/>
  <div className="beauty-perfume-copy"><h1>{catalog.theme.headline||catalog.theme.name}</h1><h2>{item.name}</h2><p>{item.description}</p><Price item={item} showPrice={showPrice}/>
   <button type="button" className="beauty-cta" onClick={()=>onOpen(item.id)}>Conhecer fragrância</button>
   <div className="beauty-slide-controls"><button type="button" onClick={()=>select(index-1,-1)} aria-label="Fragrância anterior"><ChevronLeft/></button><span>{index+1} / {items.length}</span><button type="button" onClick={()=>select(index+1,1)} aria-label="Próxima fragrância"><ChevronRight/></button></div>
  </div><div className="beauty-perfume-visual">
   <AnimatePresence initial={false} custom={direction}><motion.div className="beauty-perfume-scene" key={item.id} custom={direction} variants={variants} initial={reduce?false:"enter"} animate="center" exit={reduce?undefined:"exit"} transition={{duration:reduce?0:.65,ease:[.32,.72,.24,1]}}>
    {item.photos[1]&&<ResilientImage className="beauty-perfume-background" sources={[item.photos[1]]} alt="" fallback={null}/>}
    <ResilientImage className={item.photos[1]?"beauty-perfume-bottle":"beauty-perfume-bottle solo"} sources={item.photos.slice(0,1)} alt={item.name} fallback={<span>{item.name}</span>}/>
   </motion.div></AnimatePresence>
  </div>
  <div className="beauty-perfume-pills">{items.map((p,i)=><button key={p.id} type="button" aria-pressed={i===index} onClick={()=>select(i)}>{p.name}</button>)}</div>
  <Campaign catalog={catalog}/>
 </section>;
}
export function CosmeticHero({catalog,items,showPrice,onOpen}:HeroProps){
 const {item,index,select}=useSelection(items),reduce=useReducedMotion();
 if(!item)return <Campaign catalog={catalog}/>;
 return <section className="beauty-cosmetic-hero" aria-label="Produtos em destaque">
  <div className="beauty-cosmetic-copy"><p className="beauty-segment">{catalog.theme.segment}</p><h1>{catalog.theme.headline||catalog.theme.name}</h1><p>{item.description}</p>
   <div className="beauty-swatches" aria-label="Escolher produto">{items.map((p,i)=><button key={p.id} aria-label={p.name} aria-pressed={i===index} onClick={()=>select(i)} type="button" style={catalog.id==="demo"&&demoSwatches[p.id]?{background:demoSwatches[p.id]}:undefined}><ResilientImage sources={p.photos.slice(0,1)} alt="" fallback={<span>{p.name.slice(0,1)}</span>}/></button>)}</div>
   <div className="beauty-current"><span>{item.name}</span><Price item={item} showPrice={showPrice}/></div>
   <button className="beauty-cta" type="button" onClick={()=>onOpen(item.id)}>Conhecer produto</button>
  </div><div className="beauty-cosmetic-visual"><AnimatePresence initial={false} mode="wait"><motion.div key={item.id} initial={reduce?false:{opacity:0,scale:1.03}} animate={{opacity:1,scale:1}} exit={reduce?undefined:{opacity:0}} transition={{duration:reduce?0:.24}}><ResilientImage sources={item.photos} alt={item.name} fallback={<span>{item.name}</span>}/></motion.div></AnimatePresence>
   <button type="button" className="beauty-prev" aria-label="Produto anterior" onClick={()=>select(index-1)}><ChevronLeft/></button><button type="button" className="beauty-next" aria-label="Próximo produto" onClick={()=>select(index+1)}><ChevronRight/></button>
  </div><Campaign catalog={catalog}/>
 </section>;
}
