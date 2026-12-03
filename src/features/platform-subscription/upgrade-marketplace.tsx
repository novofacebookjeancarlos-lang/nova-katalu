import {useCallback,useEffect,useState} from "react";
import {Link} from "@tanstack/react-router";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ArrowRight,Check,RefreshCw,Search,ShieldCheck,PackagePlus} from "lucide-react";
import {PageHeading,LoadingState,EmptyState} from "../../ui/vitrina/dashboard";
import {UpgradeMark} from "./upgrade-mark";
import {upgrades,upgradeState,type UpgradeOverview,type UpgradeSummary,type UpgradeInfo} from "./upgrade-catalog";
import type {UpgradeKind} from "./upgrade-policy";
import {formatBillingMoney} from "./plan-account";
import {UpgradeDetail} from "./upgrade-screen";
import "./upgrade-marketplace.css";
export type UpgradeRequest=(url:string,init?:RequestInit)=>Promise<Response>;
export function UpgradeMarketplace({db,selected}:{db:SupabaseClient;selected?:UpgradeKind}){
 const [data,setData]=useState<UpgradeOverview|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(false);
 const [filter,setFilter]=useState<"all"|"active">("all"),[query,setQuery]=useState("");
 const authorized=useCallback<UpgradeRequest>(async(url,init)=>{
  const {data}=await db.auth.getSession();if(!data.session)throw Error("Sessão expirada.");
  const headers=new Headers(init?.headers);headers.set("Authorization","Bearer "+data.session.access_token);
  return fetch(url,{...init,headers});
 },[db]);
 const reload=useCallback(async()=>{
  setLoading(true);setError(false);
  try{
   const res=await authorized("/api/billing/account?upgrades=1");if(!res.ok)throw Error();
   const payload=await res.json() as UpgradeOverview;
   if(!Array.isArray(payload.upgrades)||upgrades.some(info=>!payload.upgrades.find(row=>row.kind===info.kind)))throw Error();
   setData(payload);return true;
  }catch{setError(true);return false;}finally{setLoading(false);}
 },[authorized]);
 useEffect(()=>{void reload();},[reload]);
 const chosen=selected?upgrades.find(x=>x.kind===selected):undefined;
 const activeCount=data?.upgrades.filter(x=>x.allowed||x.status!==null).length??0;
 const normalize=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const shown=upgrades.filter(info=>(filter==="all"||data?.upgrades.some(x=>x.kind===info.kind&&(x.allowed||x.status!==null)))&&normalize(info.title+" "+info.category+" "+info.publisher).includes(normalize(query.trim())));
 return <div className="upgrade-market">
  {chosen?<><Link className="upgrade-back" to="/painel" search={{secao:"upgrades"}}>← Voltar para todos os upgrades</Link>
   {data&&<UpgradeDetail key={chosen.kind} db={db} info={chosen} summary={data.upgrades.find(row=>row.kind===chosen.kind)!} sandbox={data.sandbox} stale={error||loading} authorized={authorized} reload={reload}/>}</>:<>
   <PageHeading title="Upgrades" description="Escolha os recursos que fazem sentido para sua loja." actions={<button type="button" className="upgrade-secondary" onClick={()=>void reload()} disabled={loading}><RefreshCw size={16} aria-hidden="true"/> Atualizar</button>}/>
   <section className="upgrade-intro" aria-label="Central de upgrades"><div><span className="upgrade-intro-label">Sua loja, do seu jeito</span><h2>Mais possibilidades para o seu negócio</h2><p>Adicione ferramentas de vendas, produtividade e gestão quando precisar, sem mudar seu plano principal.</p></div><span className="upgrade-intro-art"><PackagePlus size={56} strokeWidth={1.5} aria-hidden="true"/></span></section>
   <div className="upgrade-toolbar"><div className="upgrade-tabs" role="group" aria-label="Filtrar upgrades"><button type="button" aria-pressed={filter==="all"} onClick={()=>setFilter("all")}>Todos <span>{upgrades.length}</span></button><button type="button" aria-pressed={filter==="active"} onClick={()=>setFilter("active")}>Meus upgrades <span>{activeCount}</span></button></div><label className="upgrade-search"><Search size={17} aria-hidden="true"/><input type="search" aria-label="Buscar upgrade" placeholder="Buscar upgrade" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
   {data&&<div className="upgrade-grid" aria-label="Catálogo de upgrades">{shown.map(info=><UpgradeCard key={info.kind} info={info} summary={data.upgrades.find(row=>row.kind===info.kind)!}/>)}</div>}
   {data&&!shown.length&&<div className="upgrade-surface"><EmptyState title={filter==="active"?"Nenhum upgrade contratado ou liberado":"Nenhum upgrade encontrado"} description="Explore os serviços disponíveis na central." action={<button type="button" className="upgrade-secondary" onClick={()=>{setFilter("all");setQuery("");}}>Ver todos</button>}/></div>}
   <footer className="upgrade-footer"><ShieldCheck size={21} aria-hidden="true"/><div><strong>Você escolhe o que adicionar</strong><p>Assinaturas independentes do plano principal. Nenhum valor é cobrado sem sua confirmação.</p></div></footer>
  </>}
  {!data&&loading&&<LoadingState label="Carregando catálogo de upgrades"/>}
  {error&&<div className="upgrade-error" role="alert"><p>Não foi possível consultar os upgrades. Nenhuma alteração foi realizada.</p><button type="button" className="upgrade-secondary" onClick={()=>void reload()}>Tentar novamente</button></div>}
 </div>;
}
function UpgradeCard({info,summary}:{info:UpgradeInfo;summary:UpgradeSummary}){
 const status=upgradeState(summary);
 const action=summary.allowed||summary.canInvoice||summary.canCancel?"Gerenciar":summary.canContract?"Ativar upgrade":"Ver detalhes";
 return <article className="upgrade-card" data-kind={info.kind}>
  <div className="upgrade-card-top"><UpgradeMark kind={info.kind}/><span className="kd-status" data-tone={status.tone}>{status.label}</span></div>
  <div className="upgrade-card-title"><span>{info.category} · {info.publisher}</span><h2>{info.title}</h2><p>{info.description}</p></div>
  <ul className="upgrade-features">{info.features.map(feature=><li key={feature}><Check size={16} aria-hidden="true"/>{feature}</li>)}</ul>
  <div className="upgrade-card-bottom"><div className="upgrade-price">{summary.monthlyCents!==null?<><strong>{formatBillingMoney(summary.monthlyCents)}</strong><small>/ mês</small></>:<strong className="upgrade-price-unset">Preço a definir</strong>}</div>
   <Link className={summary.canContract||summary.allowed?"upgrade-primary":"upgrade-secondary"} to="/painel" search={{secao:"upgrades",upgrade:info.kind}} aria-label={action+": "+info.title}>{action}<ArrowRight size={16} aria-hidden="true"/></Link></div>
 </article>;
}
