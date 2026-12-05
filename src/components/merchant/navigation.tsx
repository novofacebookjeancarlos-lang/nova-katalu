import {CreditCard,LogOut,UserRound,ChevronDown} from "lucide-react";
import {useEffect,useState,useId,type ReactNode} from "react";
import {Link} from "@tanstack/react-router";
import {AdminShell} from "../../ui/vitrina/admin-shell";
import type {SalesMode} from "../../lib/catalog";
import {sections,visibleGroups,primaryNavigationSection,groupFor,sectionLabel,type Section} from "./navigation-model";
import "./navigation-shell.css";
export {sections,type Section} from "./navigation-model";

function SectionLink({id,section,previewHref,onClick,label}:{id:Section;section:Section;previewHref:string;onClick?:()=>void;label?:string}){
 const item=sections.find(s=>s.id===id)!;const Icon=item.icon;const caption=label??item.label;
 if(id==="previa")return <a href={previewHref} title={caption} aria-label={caption} onClick={onClick}><Icon aria-hidden="true"/><span className="ka-text">{caption}</span></a>;
 return <Link to="/painel" search={id==="visao-geral"?{}:{secao:id}} activeOptions={{exact:true}}
  aria-current={section===id?"page":undefined} title={caption} aria-label={caption} onClick={onClick}><Icon aria-hidden="true"/><span className="ka-text">{caption}</span></Link>;
}
function MerchantNavigation({section,ready,previewHref,mode,onClick}:{section:Section;ready?:boolean;previewHref:string;mode:SalesMode;onClick?:()=>void}){
 const prefix=useId(),selected=groupFor(section,mode),current=primaryNavigationSection(section,mode);
 const [open,setOpen]=useState<string[]>(()=>selected?[selected]:[]);
 useEffect(()=>{setOpen(selected?[selected]:[]);},[selected]);
 function toggle(id:string){setOpen(current=>current.includes(id)?current.filter(x=>x!==id):[id]);}
 return <nav aria-label="Operação da loja" className="merchant-topic-nav">
  <div className="ka-group merchant-nav-group"><span className="ka-label merchant-nav-label">Início</span><SectionLink id="visao-geral" section={current} previewHref={previewHref} onClick={onClick}/>
   {ready&&<SectionLink id="configurar-loja" label={sectionLabel("configurar-loja",mode)} section={current} previewHref={previewHref} onClick={onClick}/>}</div>
  {ready&&visibleGroups(mode).map(group=>{const Icon=group.icon,expanded=open.includes(group.id);
   return <div className="ka-group merchant-nav-group merchant-topic" key={group.id}>
    <button type="button" className="merchant-topic-toggle" aria-expanded={expanded} aria-label={group.label} title={group.label}
     aria-controls={prefix+"-"+group.id} data-active={selected===group.id} onClick={()=>toggle(group.id)}>
     <Icon aria-hidden="true"/><span className="ka-text">{group.label}</span><ChevronDown className="merchant-topic-chevron" aria-hidden="true"/>
    </button>
    <div className="merchant-topic-items" id={prefix+"-"+group.id} hidden={!expanded}>{group.items.map(id=><SectionLink key={id} id={id} section={current} previewHref={previewHref} onClick={onClick}/>)}</div>
   </div>;
  })}
  {ready&&<div className="ka-group merchant-nav-group merchant-upgrade-link"><SectionLink id="upgrades" section={current} previewHref={previewHref} onClick={onClick}/></div>}
 </nav>;
}
/** Single visual authority for the merchant panel.
 * Commercial status gates navigation and actions, never the shell.
 * Onboarding progress stays in ShopEditor and must not select a second layout. */
export function Workspace({section,ready,storefrontHref,signOut,children,mode="catalog"}:{
 section:Section;ready?:boolean;storefrontHref?:string;signOut?:()=>void;children:ReactNode;mode?:SalesMode;
}){
 const previewHref=storefrontHref??"/painel?secao=previa";
 return <AdminShell kind="merchant" immersive={ready&&section==="ia"} title={sectionLabel(section,mode)}
  navigation={<MerchantNavigation section={section} ready={ready} mode={mode} previewHref={previewHref}/>}
  account={<nav aria-label="Conta"><a href="/checkout"><CreditCard aria-hidden="true"/><span className="ka-text">Meu plano</span></a><a href="/conta"><UserRound aria-hidden="true"/><span className="ka-text">Minha conta</span></a>{signOut&&<button type="button" onClick={signOut}><LogOut aria-hidden="true"/><span className="ka-text">Sair da conta</span></button>}</nav>}>
  <div className="merchant-content">{children}</div>
 </AdminShell>;
}
