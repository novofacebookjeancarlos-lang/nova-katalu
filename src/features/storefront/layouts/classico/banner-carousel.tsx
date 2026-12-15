import { ResilientImage } from "./media";
import { motion,useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import "./banner-carousel.css";
export function BannerCarousel({urls,title,onCampaignClick,lazy=false,priority=true}: {urls: string[];title: string;onCampaignClick?: () => void;lazy?:boolean;priority?:boolean}) {
  const reduceMotion=useReducedMotion();
  const [index,setIndex] = useState(0);
  const [paused,setPaused] = useState(false);
  const [hovered,setHovered] = useState(false);
  const [focused,setFocused] = useState(false);
  const [reduced,setReduced] = useState(false);
  const active = Math.min(index, Math.max(0, urls.length-1));
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update(); media.addEventListener("change",update);
    return () => media.removeEventListener("change",update);
  },[]);
  useEffect(() => {
    if (urls.length < 2 || paused || hovered || focused || reduced) return;
    const timer = window.setInterval(() => setIndex(value => (Math.min(value,urls.length-1)+1)%urls.length),6000);
    return () => window.clearInterval(timer);
  },[urls.length,paused,hovered,focused,reduced]);
  const go = (delta: number) => {setPaused(true);setIndex((active+delta+urls.length)%urls.length);};
  if (!urls.length) return null;
  const image = <ResilientImage sources={[urls[active]!]} alt={`${title} — banner ${active+1} de ${urls.length}`} loading={lazy?"lazy":"eager"} fetchPriority={priority&&active===0?"high":"auto"} fallback={<div className="shop-banner-fallback" data-banner-part="fallback"><strong>{title}</strong><span>Explore os produtos da loja</span></div>}/>;
  return <section className="shop-banner-carousel" data-banner-part="carousel" data-layout-banner="classico" aria-label="Banners da loja"
    onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
    onFocusCapture={() => setFocused(true)} onBlurCapture={e => {if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);}}>
    <h1 className="shop-banner-heading" data-banner-part="heading">{title}</h1>
    <div className="shop-banner-stage" data-banner-part="stage">
      {onCampaignClick ? <a className="shop-banner-link" data-banner-part="link" href="#produtos" onClick={onCampaignClick} aria-label="Ver produtos da campanha">{image}</a> : image}
      {urls.length>1 && <>
        <button className="shop-banner-arrow previous" data-banner-part="arrow" data-banner-direction="previous" type="button" aria-label="Banner anterior" onClick={() => go(-1)}><ChevronLeft aria-hidden="true"/></button>
        <button className="shop-banner-arrow next" data-banner-part="arrow" data-banner-direction="next" type="button" aria-label="Próximo banner" onClick={() => go(1)}><ChevronRight aria-hidden="true"/></button>
      </>}
    </div>
    {urls.length>1 && <div className="shop-banner-controls" data-banner-part="controls" role="group" aria-label="Navegação dos banners">
      {urls.map((url,i) => <button key={url} type="button" className="shop-banner-dot" data-banner-part="dot" aria-label={`Ir para banner ${i+1}`} aria-pressed={active===i} onClick={() => {setIndex(i);setPaused(true);}}><motion.span layout={!reduceMotion} transition={reduceMotion?{duration:0}:{type:"spring",bounce:.1,duration:.4}}/></button>)}
      {!reduced && <button type="button" className="shop-banner-pause" data-banner-part="pause" aria-label={paused?"Reproduzir banners":"Pausar banners"} onClick={() => setPaused(v=>!v)}>{paused?<Play size={16} aria-hidden="true"/>:<Pause size={16} aria-hidden="true"/>}</button>}
    </div>}
  </section>;
}
