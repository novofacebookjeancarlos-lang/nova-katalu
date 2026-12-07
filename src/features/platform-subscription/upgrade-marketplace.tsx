import {useCallback,useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {RefreshCw,ArrowUpRight,ArrowRight} from "lucide-react";
import { ResourceIcon } from "./resource-icon";
import {ActionButton,InlineStatus,Panel,StatusBadge} from "../../ui/vitrina/primitives";
import {catalog,commercialError,state as commercialState,quote as requestQuote,accept,merchantFinance} from "../commercial-ui/client";
import {OperationPayment} from "../commercial-ui/operation-payment";
import {money,shortDate,type CommercialOffer,type CommercialState,type CommercialQuote,type MerchantFinance,isScheduledOperation} from "../commercial-ui/contracts";
import {BulkWorkspace} from "../bulk-ai/bulk-workspace";
import {GoogleFeedWorkspace} from "../google-feed/feed-workspace";
import {ErpWorkspace} from "../erp-export/export-workspace";
import {DomainSettings} from "../custom-domain/domain-settings";
import {upgrades} from "./upgrade-catalog";
import type {UpgradeKind} from "./upgrade-policy";
import "../commercial-ui/commercial-ui.css";
/** Turbine always reads Adão's published catalog and signed access. No old addon invoices. */
export function UpgradeMarketplace({db,selected}:{db:SupabaseClient;selected?:UpgradeKind}){
 const [offers,setOffers]=useState<CommercialOffer[]>([]),[rights,setRights]=useState<CommercialState|null>(null);
 const [busy,setBusy]=useState(false),[quote,setQuote]=useState<CommercialQuote|null>(null),[schedule,setSchedule]=useState(false),[selection,setSelection]=useState<CommercialOffer|null>(null),[quantity,setQuantity]=useState(1),[acceptedId,setAcceptedId]=useState<string|null>(null),[operationId,setOperationId]=useState("");
 const [finance,setFinance]=useState<MerchantFinance|null>(null);
 const [changes,setChanges]=useState<Record<string,{offer:CommercialOffer;quantity:number}>>({});
 const [loading,setLoading]=useState(true),[error,setError]=useState(""),[query,setQuery]=useState("");
 const reload=useCallback(async()=>{setLoading(true);setError("");try{
  const [items,access]=await Promise.all([catalog(db),commercialState(db)]);
  setOffers(items);setRights(access);
  setFinance(null);
  if(access.subscriptionId){const snapshot=await merchantFinance(db);if(snapshot.subscriptionId!==access.subscriptionId)throw Error('COMMERCIAL_FINANCE_SCOPE');setFinance(snapshot);}
 }catch(e){setError(commercialError(e));}finally{setLoading(false);}},[db]);
 useEffect(()=>{if(!selected)void reload();},[reload,selected]);
 const shown=offers.filter(o=>o.kind!=="base").filter(o=>(o.name+" "+o.code).toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR")));
 async function makeQuote(){
  if(!rights||!selection||busy||!rights.projectedItems?.length)return;
  setBusy(true);setError("");setQuote(null);
  try{
   const basket=new Map<string,{offerId:string;quantity:number}>();
   for(const item of rights.projectedItems){
    if(item.code===selection.code||changes[item.code])continue;
    const published=offers.find(o=>o.code===item.code&&o.offerId&&o.state==="available"&&o.version===item.priceVersion);
    if(!published?.offerId)throw Error("COMMERCIAL_EXISTING_PRICE_UNAVAILABLE");
    basket.set(item.code,{offerId:published.offerId,quantity:(basket.get(item.code)?.quantity??0)+item.quantity});
   }
   for(const [code,c] of Object.entries(changes))if(code!==selection.code&&c.quantity>0&&c.offer.offerId)basket.set(code,{offerId:c.offer.offerId,quantity:c.quantity});
   if(quantity>0&&selection.offerId)basket.set(selection.code,{offerId:selection.offerId,quantity});
   const result=await requestQuote(db,[...basket.values()],schedule?"next_renewal":"immediate");
   setQuote(result);setOperationId(crypto.randomUUID());
  }catch(e){setError(commercialError(e));}finally{setBusy(false);}
 }
 async function confirm(){
  if(!quote||busy||!operationId)return;setBusy(true);setError("");
  try{await accept(db,quote,operationId);setAcceptedId(quote.terms.chargeCents>0?operationId:null);setQuote(null);setSelection(null);setChanges({});await reload();}
  catch(e){setError(commercialError(e));}finally{setBusy(false);}
 }
 const resource=upgrades.find(item=>item.kind===selected);
 if(resource)return <section className="commercial-account" aria-label={resource.title}>
   <header className="commercial-account-head"><h1>{resource.title}</h1><div className="commercial-action-bar"><a className="vt-button" data-variant="secondary" href="/painel?secao=upgrades">Voltar para Turbine seu plano</a></div></header>
   {resource.kind==="bulk_ai"&&<BulkWorkspace db={db}/>}
   {resource.kind==="google_feed"&&<GoogleFeedWorkspace db={db}/>}
   {resource.kind==="erp_export"&&<ErpWorkspace db={db}/>}
   {resource.kind==="domain"&&<DomainSettings db={db}/>}
 </section>;
 return <section className="commercial-account" aria-label="Turbine seu plano">
  <header className="commercial-account-head"><h1>Turbine seu plano</h1><p>Mais capacidade e ferramentas, com uma única mensalidade consolidada. Nenhum valor é cobrado nesta página sem a confirmação do contrato.</p></header>
  <div className="commercial-action-bar"><ActionButton variant="secondary" disabled={loading} onClick={()=>void reload()}><RefreshCw size={15}/> Atualizar</ActionButton><a className="vt-button" data-variant="secondary" href="/checkout">Ver meu plano <ArrowUpRight size={15}/></a></div>
  <Panel title="Gerenciar recursos" description="Acesse as ferramentas existentes. Cada serviço verifica sua disponibilidade e os direitos da sua loja.">
   <nav className="commercial-action-bar" aria-label="Gerenciar integrações e adicionais">
    {upgrades.map(item=><a key={item.kind} className="vt-button" data-variant="secondary" href={"/painel?secao=upgrades&upgrade="+item.kind}>{item.title}<ArrowRight size={16} aria-hidden="true"/></a>)}
   </nav>
  </Panel>
  {loading&&<p className="vt-loading-block" role="status">Consultando recursos contratados…</p>}
  {error&&<InlineStatus tone="danger">{error}</InlineStatus>}
  {!loading&&rights&&<>
   <div className="commercial-summary" aria-label="Resumo da assinatura">
    <div><span>Plano vigente</span><strong>{rights.mode==="catalog"?"Catálogo":rights.mode==="storefront"?"Loja virtual":"Não contratado"}</strong></div>
    <div><span>Mensalidade consolidada</span><strong>{typeof rights.monthlyTotalCents==="number"?money(rights.monthlyTotalCents):"A confirmar"}</strong></div>
    <div><span>Próximo vencimento</span><strong>{shortDate(rights.nextDueOn)}</strong></div>
   </div>
   <Panel title="Recursos e consumo" description="Os direitos são definidos pelo núcleo comercial, não pelas configurações desta tela.">
    <div className="commercial-summary"><div><span>Produtos</span><strong>{rights.productsUsed??"—"} / {rights.limits?.products??"—"}</strong></div>
     <div><span>Fotos por produto</span><strong>{rights.limits?.photos_per_product??"—"}</strong></div>
     <div><span>Serviços ativos</span><strong>{rights.services?.length??0}</strong></div></div>
    <div className="commercial-action-bar"><StatusBadge tone={rights.allowed?"success":"warning"}>{rights.allowed?"Contrato vigente":"Sem acesso comercial"}</StatusBadge></div>
   </Panel>
   <Panel title="Adicionais disponíveis" description="Os preços e a disponibilidade são publicados no Control. Um adicional sem preço não pode ser contratado.">
    <label className="vt-field">Buscar recurso<input type="search" placeholder="Produtos, fotos, domínio, Google Shopping, Bling…" value={query} onChange={event=>setQuery(event.target.value)}/></label>
    <div className="commercial-turbine-grid">{shown.map(item=><article key={item.code} className="commercial-turbine-item">
      <div className="commercial-resource-top"><ResourceIcon code={item.code} kind={item.kind}/><StatusBadge tone={item.state==="available"?"success":"warning"}>{item.state==="available"?"Oferta publicada":"Aguardando Control"}</StatusBadge></div>
      <div className="commercial-resource-description"><h3>{item.name}</h3><p>{item.kind==="expansion"?"Amplie os recursos contratados.":item.kind==="consumption"?"Serviço por consumo.":"Integração ou serviço para sua loja."}</p></div>
      <div className="commercial-resource-price" data-configured={item.kind==="consumption"||item.state==="available"&&item.monthlyUnitCents!==null}><span>Condição comercial</span><strong>{item.kind==="consumption"?"Consumo pré-pago, sem mensalidade":item.state==="available"&&item.monthlyUnitCents!==null?money(item.monthlyUnitCents)+" por unidade / mês":"Preço não configurado"}</strong></div>
      {item.kind==="consumption"?<StatusBadge tone={rights.services?.includes("ai_usage")?"success":"warning"}>{rights.services?.includes("ai_usage")?"Disponível no painel de IA":"Não habilitado"}</StatusBadge>:<ActionButton variant="primary" disabled={busy||!!quote||!finance||!!finance.cancellation||rights.source!=="paid"||item.state!=="available"||!item.offerId||!(item.mode==="any"||item.mode===rights.mode)} onClick={()=>{if(selection)setChanges(prev=>({...prev,[selection.code]:{offer:selection,quantity}}));setSelection(item);setQuantity(changes[item.code]?.quantity??(rights.projectedItems?.filter(x=>x.code===item.code).reduce((n,x)=>n+x.quantity,0)||1));setSchedule(false);setError("");}}>Alterar quantidade <ArrowRight size={16} aria-hidden="true"/></ActionButton>}
     </article>)}</div>
     {!shown.length&&<p role="status">Nenhum recurso corresponde à sua busca.</p>}
   </Panel>
   {rights.source==="trial"&&<InlineStatus tone="info">A cortesia do plano-base permanece vigente. A contratação de adicionais durante a cortesia depende das condições comerciais.</InlineStatus>}
   {selection&&<Panel title={"Alterar "+selection.name} description="Quantidade total desejada. Zero remove o adicional na próxima renovação. Selecione outros adicionais para combinar uma única cotação.">
     <div className="form-grid"><label>Quantidade<input type="number" min={0} max={selection.maxQuantity} value={quantity} disabled={!!quote} onChange={e=>setQuantity(Number(e.target.value))}/></label><label><input type="checkbox" checked={schedule} disabled={!!quote} onChange={e=>setSchedule(e.target.checked)}/> Agendar para a próxima renovação</label></div>
     {Object.values(changes).filter(c=>c.offer.code!==selection.code).map(c=><p key={c.offer.code}>{c.offer.name}: {c.quantity} un.</p>)}
     {!quote&&<ActionButton busy={busy} disabled={!Number.isSafeInteger(quantity)||quantity<0||quantity>selection.maxQuantity} onClick={()=>void makeQuote()}>Conferir cotação</ActionButton>}
     {quote&&<><ul className="commercial-quote-list">{quote.items.map(row=><li key={row.offerId}>{row.code} · {row.quantity} <strong>{money(row.lineCents)}</strong></li>)}</ul><div className="commercial-summary"><div><span>Pagamento agora</span><strong>{money(quote.terms.chargeCents)}</strong></div><div><span>Nova mensalidade</span><strong>{money(quote.monthlyTotalCents)}</strong></div><div><span>Ativação</span><strong>{shortDate(quote.terms.activationOn)}</strong></div></div><ActionButton busy={busy} onClick={()=>void confirm()}>Confirmar alteração</ActionButton></>}
     <ActionButton variant="secondary" disabled={busy} onClick={()=>{setQuote(null);setSelection(null);setChanges({});}}>Voltar</ActionButton>
   </Panel>}
   {(finance?.operations??[]).filter(op=>op.kind!=="initial"&&!isScheduledOperation(op)).map(op=><OperationPayment key={op.operationId} db={db} operationId={op.operationId} initial={false} onRefresh={()=>void reload()}/>)}
   {acceptedId&&(!finance||finance.operations.some(x=>x.operationId===acceptedId))&&!finance?.operations.some(x=>x.operationId===acceptedId)&&<OperationPayment db={db} operationId={acceptedId} initial={false} onRefresh={()=>void reload()}/>}
   {(finance?.operations??[]).filter(isScheduledOperation).map(op=><InlineStatus key={op.operationId} tone="info">Alteração agendada: {shortDate(op.scheduledFor)}. Direitos sujeitos à confirmação financeira.</InlineStatus>)}
  </>}
 </section>;
}
