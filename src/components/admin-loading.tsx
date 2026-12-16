import { useLocation } from "@tanstack/react-router";
import { sections } from "./merchant/navigation-model";

const routeNames:Record<string,string>={"/control":"Administração","/conta":"Minha conta","/onboarding":"Configurar sua loja","/acesso":"Acessar conta","/confirmar-email":"Confirmar e-mail","/recuperar-senha":"Recuperar senha","/revenda":"Cadastrar loja","/revenda-entrada":"Abrir painel","/privacidade/solicitacoes":"Solicitações de privacidade"};
export function isAdminDocument(path:string){return path==="/painel"||Object.hasOwn(routeNames,path);}
export function AdminLoading({title,label="Carregando informações",full=false,rail=false}:{title:string;label?:string;full?:boolean;rail?:boolean}){
 const variant=title==="Aparência"?"editor":title==="Visão geral"||title==="Administração"?"dashboard":rail||!full?"list":"form";
 const content=<><h1 className="pt-boot-title">{title}</h1><p className="pt-boot-status" role="status">{label}…</p><div className="pt-boot-grid" data-variant={variant} aria-hidden="true">{[0,1,2,3].map(i=><div className="pt-boot-card" key={i}><span className="pt-boot-line"/><span className="pt-boot-line" data-short="true"/></div>)}</div><div className="pt-boot-panel" aria-hidden="true">{[0,1,2].map(i=><span className="pt-boot-line" key={i} data-short={i===0}/>)}</div></>;
 if(!full)return <section className="pt-boot-inner" data-admin-loading aria-busy="true">{content}</section>;
 return <div className="ui-root pt-boot" data-admin-boot data-rail={rail} aria-busy="true"><header className="pt-boot-head"><img className="pt-boot-logo" src="/brand/katalu-horizontal.webp" width="112" height="32" alt="Katálu"/></header>{rail&&<aside className="pt-boot-rail" aria-hidden="true">{[0,1,2,3,4,5].map(i=><span className="pt-boot-line" key={i}/>)}</aside>}<main className="pt-boot-content">{content}</main></div>;
}
export function AdminRoutePending(){
 const location=useLocation(),path=location.pathname;
 const section=new URLSearchParams(location.searchStr).get("secao");
 const title=path==="/painel"?(section==="configuracao"?"Aparência":sections.find(s=>s.id===section)?.label??"Visão geral"):(routeNames[path]??"Minha conta");
 return <AdminLoading full rail={path==="/painel"||path==="/control"} title={title} label="Preparando seu acesso"/>;
}
