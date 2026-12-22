import * as React from "react";
import {createPortal} from "react-dom";
import {ShoppingBag} from "lucide-react";
import {usePreviewImageState} from "../../../shared/media-state";
import {NorteMark} from "../brand-mark";
type Props={name:string;logo?:string;count:number;onBag?:()=>void;home:()=>void;collectionId:string;editorial:boolean;railVisible:boolean;detail:boolean;preview?:boolean;demo?:boolean;portalStyle:React.CSSProperties};

// A merchant-supplied logo is the wordmark itself, not a square product thumbnail.
function StoreBrand({name,logo,demo}:{name:string;logo?:string;demo?:boolean}){
 const {display,unavailable,fail}=usePreviewImageState(logo,"eager");
 if(demo)return <NorteMark/>;
 return display.url&&!unavailable
  ?<img className="pm-sf-brand-logo" src={display.url} alt={name} decoding="async" onError={fail} draggable={false}/>
  :<span>{name}</span>;
}

// ORIGINAL STILLFORM header's scroll-dependent blur and staggered mobile menu.
// Routes, bag and wordmark come from Katáluu.
export function StudioHeader({name,logo,count,onBag,home,collectionId,editorial,railVisible,detail,preview,demo,portalStyle}:Props){
 const [scrolled,setScrolled]=React.useState(false),[menuOpen,setMenuOpen]=React.useState(false),[mounted,setMounted]=React.useState(false);
 const menuRef=React.useRef<HTMLDivElement>(null),trigger=React.useRef<HTMLButtonElement>(null);
 const restoreFocus=React.useRef(true);
 const links=[{label:"Loja",href:"#"+collectionId},...(railVisible?[{label:"Coleção",href:"#rail"}]:[]),...(editorial?[{label:"Lookbook",href:"#lookbook"}]:[])];
 React.useEffect(()=>{
  setMounted(true);
  const onScroll=()=>setScrolled(window.scrollY>8);onScroll();
  window.addEventListener("scroll",onScroll,{passive:true});
  return ()=>window.removeEventListener("scroll",onScroll);
 },[]);
 React.useEffect(()=>{setMenuOpen(false);},[detail,preview]);
 React.useEffect(()=>{
  if(!menuOpen)return;
  const previous=document.body.style.overflow;document.body.style.overflow="hidden";
  menuRef.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  const key=(event:KeyboardEvent)=>{
   if(event.key==="Escape"){event.preventDefault();setMenuOpen(false);return;}
   if(event.key!=="Tab")return;
   const items=[...(menuRef.current?.querySelectorAll<HTMLElement>("a[href],button")??[])],first=items[0],last=items.at(-1);
   if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
   else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
  };
  const desktop=window.matchMedia("(min-width: 768px)");
  const onResize=()=>{if(desktop.matches){restoreFocus.current=false;setMenuOpen(false);}};
  desktop.addEventListener("change",onResize);
  onResize();
  document.addEventListener("keydown",key);
  return ()=>{
   document.body.style.overflow=previous;
   desktop.removeEventListener("change",onResize);
   document.removeEventListener("keydown",key);
   if(restoreFocus.current)trigger.current?.focus({preventScroll:true});
  };
 },[menuOpen]);
 return <header className="pm-sf-header transition-[background-color,border-color,backdrop-filter] duration-500" data-solid={scrolled||detail} data-preview={preview||undefined}>
   <div className="mx-auto grid h-16 max-w-[1600px] grid-cols-[1fr_auto_1fr] items-center px-4 sm:px-6 lg:px-10">
    {!detail&&<><nav aria-label="Menu principal" className="hidden items-center gap-8 md:flex">{links.map(link=><a key={link.href} href={link.href} className="pm-sf-label pm-sf-link py-1">{link.label}</a>)}</nav>{preview?<a href={"#"+collectionId} className="pm-sf-label md:hidden">Loja</a>:<button ref={trigger} type="button" className="pm-sf-label justify-self-start md:hidden" aria-expanded={menuOpen} onClick={()=>{restoreFocus.current=true;setMenuOpen(true);}}>Menu</button>}</>}
    {detail&&<button type="button" className="pm-sf-label justify-self-start" onClick={home}>Voltar</button>}
    <button type="button" onClick={home} className="pm-sf-brand col-start-2 justify-self-center px-2 py-2" aria-label={name+", início"}><StoreBrand name={name} logo={logo} demo={demo}/></button>
    {onBag&&<button type="button" onClick={onBag} className="pm-sf-bag justify-self-end" aria-label={`Sacola, ${count} itens`}><ShoppingBag size={18}/><span className="pm-sf-label">{count}</span></button>}
   </div>
   {mounted&&!detail&&!preview&&createPortal(<div className="pm-stillform-portal pm-sf-menu-portal" data-layout-boundary="premium-masculino" style={portalStyle}><div ref={menuRef} role="dialog" aria-modal="true" aria-label="Menu" inert={!menuOpen} className={`pm-sf-mobile-menu fixed inset-0 z-50 flex flex-col px-4 transition-[opacity,visibility] duration-500 sm:px-6 md:hidden ${menuOpen?"visible opacity-100":"invisible opacity-0"}`}>
    <div className="flex h-16 items-center justify-between"><span className="pm-sf-brand"><StoreBrand name={name} logo={logo} demo={demo}/></span><button type="button" className="pm-sf-label" onClick={()=>setMenuOpen(false)} data-autofocus>Fechar</button></div>
    <nav aria-label="Menu móvel" className="mt-10 flex flex-col">{links.map((link,i)=><a key={link.href} href={link.href} onClick={()=>{restoreFocus.current=false;setMenuOpen(false);}} className={`pm-sf-wide border-b border-border py-5 text-[2rem] font-extralight tracking-[-0.01em] transition-[opacity,translate] duration-700 motion-reduce:transition-none ${menuOpen?"translate-y-0 opacity-100":"translate-y-3 opacity-0"}`} style={{transitionDelay:menuOpen?`${120+i*60}ms`:"0ms"}}>{link.label}</a>)}</nav>
   </div></div>,document.body)}
 </header>;
}
