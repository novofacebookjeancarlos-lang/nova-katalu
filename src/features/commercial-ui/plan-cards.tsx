import {useEffect,useState} from "react";
import {ArrowRight,Check,RefreshCw} from "lucide-react";
import {catalogPresentation} from "./client";
import {money,publicBasePlans,type CommercialOffer} from "./contracts";
import {InlineStatus,ActionButton} from "../../ui/vitrina/primitives";
import "./commercial-ui.css";

export function usePublishedPlans(){
 const [offers,setOffers]=useState<CommercialOffer[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(false),[revision,setRevision]=useState(0),[trial,setTrial]=useState(false);
 useEffect(()=>{const controller=new AbortController();setLoading(true);setError(false);
  void catalogPresentation().then(result=>{if(!controller.signal.aborted){setOffers(publicBasePlans(result.offers));setTrial(result.trialCampaignEnabled);}})
   .catch(()=>{if(!controller.signal.aborted)setError(true);})
   .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[revision]);
 return {offers,loading,error,trial,retry:()=>setRevision(n=>n+1)};
}
export function PlanCards({accountHref="/acesso?modo=cadastro"}:{accountHref?:string}){
 const presentation=usePublishedPlans();
 return <PublishedPlanCards accountHref={accountHref} presentation={presentation}/>;
}
export function PublishedPlanCards({accountHref,presentation}:{accountHref:string;presentation:ReturnType<typeof usePublishedPlans>}){
 const {offers,loading,error,trial,retry}=presentation;
 return <section className="commercial-plan-area" aria-label="Planos da Katáluu">
  {loading&&<div role="status" className="vt-loading-block">Consultando planos publicados…</div>}
  {error&&<InlineStatus tone="danger">Os planos não estão disponíveis para consulta agora. <ActionButton variant="secondary" onClick={retry}><RefreshCw size={15}/> Tentar novamente</ActionButton></InlineStatus>}
  {!loading&&!error&&!offers.length&&<InlineStatus tone="warning">Nenhum plano está publicado para contratação neste momento.</InlineStatus>}
  {!loading&&!error&&<div className="commercial-plan-grid">{offers.map(item=><article className="commercial-plan-card" data-mode={item.mode} key={item.code}>
   <div className="commercial-plan-card-top"><span>{item.mode==="catalog"?"Para vender pelo WhatsApp":"Para vender com checkout online"}</span><h3>{item.name}</h3>{item.mode==="storefront"&&<small className="commercial-plan-highlight">Para vender online</small>}</div>
   <div className="commercial-plan-price">{item.state==="available"&&item.monthlyUnitCents!==null?<><strong>{money(item.monthlyUnitCents)}</strong><span>/mês</span></>:<strong>Indisponível</strong>}</div>
   {trial&&item.state==="available"&&<p className="commercial-plan-trial"><Check size={16} aria-hidden="true"/> 7 dias grátis para novos clientes elegíveis</p>}
   <ul><li><Check size={16} aria-hidden="true"/>{item.products} produtos</li><li><Check size={16} aria-hidden="true"/>{item.photosPerProduct} fotos por produto</li><li><Check size={16} aria-hidden="true"/>Visual personalizável</li><li><Check size={16} aria-hidden="true"/>Conexão de domínio próprio inclusa</li><li><Check size={16} aria-hidden="true"/>{item.mode==="storefront"?"Checkout com Pix e cartão":"Pedidos pelo WhatsApp"}</li></ul>
   {item.state==="available"&&item.offerId?<a className="vt-button" data-variant={item.mode==="storefront"?"primary":"secondary"} href={accountHref+(accountHref.includes("?")?"&":"?")+"plano="+(item.mode==="storefront"?"storefront":"catalog")}>{trial?"Testar 7 dias grátis":"Escolher "+item.name}<ArrowRight size={17} aria-hidden="true"/></a>:<p role="status">Este plano ainda não pode ser contratado. Consulte novamente mais tarde.</p>}
  </article>)}</div>}
 </section>;
}
