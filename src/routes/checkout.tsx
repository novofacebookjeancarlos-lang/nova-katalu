import {createFileRoute} from "@tanstack/react-router";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {ArrowRight,RefreshCw,ShieldCheck} from "lucide-react";
import {browserDb} from "../lib/supabase";
import {publicStoreDomain,resolveHost} from "../lib/host-routing";
import {PublicPlans} from "../features/platform-subscription/public-plans";
import {RemoteSettingsShell} from "../components/remote-settings-shell";
import {ActionButton,InlineStatus,Panel,StatusBadge} from "../ui/vitrina/primitives";
import {ActionBar} from "../ui/vitrina/primitives";
import {catalog,commercialError,quote as requestQuote,accept as acceptQuote,state as requestState} from "../features/commercial-ui/client";
import {MerchantFinancePanel} from "../features/commercial-ui/merchant-finance";
import {OperationPayment} from "../features/commercial-ui/operation-payment";
import {InitialCheckout} from "../features/commercial-ui/initial-checkout";
import {checkoutStage} from "../features/commercial-ui/checkout-stage";
import {money,shortDate,commercialOfferName,planAccountSummary,type CommercialOffer,type CommercialQuote,type CommercialState} from "../features/commercial-ui/contracts";
import "../features/commercial-ui/commercial-ui.css";

export const Route=createFileRoute("/checkout")({component:CheckoutRoute,ssr:false});
function CheckoutRoute(){
 const domain=import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim()||publicStoreDomain;
 return resolveHost(window.location.hostname,domain).kind==="checkout"?<PublicPlans domain={domain}/>:<SubscriptionCheckout/>;
}
function SubscriptionCheckout(){
 const db=useMemo(browserDb,[]);
 const [offers,setOffers]=useState<CommercialOffer[]>([]);
 const [rights,setRights]=useState<CommercialState|null>(null);
 const [selected,setSelected]=useState<string>("");
 const [quote,setQuote]=useState<CommercialQuote|null>(null);
 const operation=useRef<string>("");
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const [error,setError]=useState(""),[pending,setPending]=useState(false);
 const [acceptedId,setAcceptedId]=useState<string|null>(null);
 const [acceptedQuote,setAcceptedQuote]=useState<CommercialQuote|null>(null);
 const reload=useCallback(async()=>{
  if(!db){setError("Não foi possível verificar sua sessão. Entre novamente na conta.");setLoading(false);return;}
  setLoading(true);setError("");
  try{const [items,current,auth]=await Promise.all([catalog(db),requestState(db),db.auth.getSession()]);
   setOffers(items.filter(x=>x.kind==="base"&&(!x.private||x.state==="available")));setRights(current);
   if(current.allowed){setAcceptedId(null);setAcceptedQuote(null);setPending(false);}
   const desired=auth.data.session?.user.user_metadata?.signup_plan;
   if(desired==="catalog"||desired==="storefront")setSelected(existing=>existing||items.find(x=>x.kind==="base"&&x.mode===desired&&x.state==="available")?.offerId||"");
  }catch(cause){setError(commercialError(cause));}
  finally{setLoading(false);}
 },[db]);
 useEffect(()=>{void reload();},[reload]);
 async function makeQuote(){
  if(!db||busy)return;
  const item=offers.find(x=>x.offerId===selected&&x.state==="available"&&x.kind==="base");
  if(!item?.offerId){setError("Escolha um plano disponível para continuar.");return;}
  setBusy(true);setError("");setQuote(null);setPending(false);
  try{const result=await requestQuote(db,[{offerId:item.offerId,quantity:1}]);
    if(result.items.length!==1||result.items[0].offerId!==item.offerId)throw new Error("COMMERCIAL_QUOTE_MISMATCH");
    operation.current=crypto.randomUUID();setQuote(result);
  }catch(cause){setError(commercialError(cause));}
  finally{setBusy(false);}
 }
 async function confirmQuote(){
  if(!db||!quote||busy||!operation.current||pending)return;
  setBusy(true);setError("");
  try{await acceptQuote(db,quote,operation.current);
   // Accepted operation is NOT evidence of settled payment or activated entitlement.
   setPending(true);setAcceptedId(operation.current);setAcceptedQuote(quote);setQuote(null);await reload();
  }catch(cause){setError(commercialError(cause));}
  finally{setBusy(false);}
 }
 const stage=checkoutStage(rights,!!quote,!!acceptedId&&acceptedQuote?.terms.operationKind==="initial");
 if(stage!=="account"){
  const operations=rights?.pendingOperations?.filter(op=>op.kind==="initial")??[];
  const initialOperations=operations.length?operations:acceptedId?[{operationId:acceptedId}]:[];
  return <InitialCheckout stage={stage} offers={offers} selected={selected} quote={stage==="payment"?acceptedQuote:quote} loading={loading} busy={busy} error={error}
    onSelect={id=>{setSelected(id);setError("");}} onQuote={()=>void makeQuote()} onConfirm={()=>void confirmQuote()}
    onBack={()=>{setQuote(null);operation.current="";}} onReload={()=>void reload()}
    payment={db&&initialOperations.length?initialOperations.map(op=><OperationPayment key={op.operationId} db={db} operationId={op.operationId} initial onRefresh={()=>void reload()}/>):null}/>;
 }
 const summary=rights?planAccountSummary(rights):null;
 return <RemoteSettingsShell title="Meu plano" subtitle="Confira seu acesso, limites e pagamentos em um só lugar.">
  <div className="commercial-account">
   
   {!db&&<InlineStatus tone="danger">Conexão indisponível. Faça login novamente para contratar.</InlineStatus>}
   {error&&<InlineStatus tone="danger">{error} <ActionButton variant="secondary" onClick={()=>void reload()}><RefreshCw size={15}/> Atualizar</ActionButton></InlineStatus>}
   {loading&&<p role="status" className="vt-loading-block">Conferindo sua assinatura e os planos publicados…</p>}
   {!loading&&rights&&<>
    {summary&&<section className="commercial-account-overview" aria-label="Seu plano atual">
     <div className="commercial-account-plan-head">
      <div><p className="commercial-eyebrow">Seu plano atual</p><h2>{rights.mode==="catalog"?"Catálogo":rights.mode==="storefront"?"Loja virtual":"Nenhum plano ativo"}</h2><p>{rights.mode==="catalog"?"Vitrine online e pedidos pelo WhatsApp":rights.mode==="storefront"?"Loja online com checkout integrado":"Consulte sua situação para continuar."}</p></div>
      <StatusBadge tone={rights.allowed?"success":"warning"}>{summary.label}</StatusBadge>
     </div>
     <dl className="commercial-account-facts">
      <div><dt>{summary.granted?"Forma de acesso":"Valor mensal dos itens ativos"}</dt><dd>{summary.granted?"Cortesia / benefício":summary.monthly===null?"Não confirmado":money(summary.monthly)}</dd></div>
      <div><dt>{summary.granted?"Benefício válido até (data exclusiva)":"Próximo vencimento"}</dt><dd>{summary.granted?(rights.source==="lifetime"?"Sem prazo":shortDate(rights.activeUntilExclusive)):summary.paid?shortDate(rights.nextDueOn):"Não confirmado"}</dd></div>
      {summary.granted&&<div><dt>Mensalidade após o benefício</dt><dd>Não confirmada</dd></div>}
     </dl>
     {summary.granted&&<p className="commercial-account-note">Seu acesso está liberado por um benefício. Isso não representa uma assinatura paga nem confirma uma cobrança futura.</p>}
     <div className="commercial-account-actions"><ActionButton variant="secondary" disabled={busy} onClick={()=>void reload()}><RefreshCw size={15}/> Atualizar situação</ActionButton>{rights.allowed&&<a className="vt-button" data-variant="secondary" href="/painel?secao=upgrades">Turbine seu plano <ArrowRight size={16}/></a>}</div>
    </section>}
    <Panel title="Limites e utilização" description="Recursos disponíveis no seu acesso atual.">
     <div className="commercial-account-usage">
      <div><span>Produtos cadastrados</span><strong>{rights.productsUsed??"—"} <small>de {rights.limits?.products??"—"}</small></strong>
       {summary?.percent!=null&&<><progress aria-label="Utilização de produtos" max={100} value={summary.percent}/><p>{summary.remaining} vagas disponíveis · {summary.percent}% utilizado</p></>}
       {summary?.remaining===0&&typeof rights.productsUsed==="number"&&rights.limits&&rights.productsUsed>rights.limits.products&&<InlineStatus tone="warning">Você ultrapassou o limite de produtos.</InlineStatus>}
      </div>
      <div><span>Fotos por produto</span><strong>{rights.limits?.photos_per_product??"—"}</strong><p>Limite individual de cada produto</p></div>
     </div>
    </Panel>
    {pending&&<InlineStatus tone="warning">Solicitação registrada. Aguarde a confirmação do pagamento antes de tentar outra contratação.</InlineStatus>}
    {summary?.granted&&<Panel title="Planos disponíveis" description="Preços publicados para novas contratações. Seu benefício atual não é alterado por esta consulta.">
      <div className="commercial-account-offers">{offers.filter(item=>!item.private&&item.state==="available"&&item.monthlyUnitCents!==null).map(item=><article key={item.code}><strong>{item.name}</strong><span>{money(item.monthlyUnitCents!)} / mês</span><small>{item.products} produtos · {item.photosPerProduct} fotos por produto</small><small>{item.mode==="storefront"?"Checkout online":"Pedidos pelo WhatsApp"}</small></article>)}</div>
    </Panel>}
    {db&&rights.subscriptionId&&<MerchantFinancePanel db={db} subscriptionId={rights.subscriptionId} paid={rights.source==="paid"} onRefresh={()=>void reload()}/>}
    {db&&(rights.pendingOperations?.length||acceptedId)?<>{(rights.pendingOperations?.length?rights.pendingOperations:[{operationId:acceptedId!,kind:"initial",state:"pending",scheduledFor:null,validUntil:null}]).map(op=><OperationPayment key={op.operationId} db={db} operationId={op.operationId} initial={op.kind==="initial"} onRefresh={()=>void reload()}/>)}</>:null}
    {!rights.allowed&&!pending&&!rights.pendingOperations?.length&&<Panel title="Escolha seu plano" description="A confirmação de e-mail antecede a contratação. Layout, produtos e imagens podem ser configurados depois.">
     <div className="commercial-plan-options">{offers.map(item=><label key={item.code} className="commercial-choice" data-active={selected===item.offerId}>
      <input type="radio" name="plan" value={item.offerId??""} checked={selected===item.offerId} disabled={item.state!=="available"||!item.offerId||busy||!!quote} onChange={()=>{setSelected(item.offerId??"");setError("");}}/>
      <span><strong>{item.name}</strong><small>{item.products} produtos · {item.photosPerProduct} fotos por produto</small></span>
      <em>{item.state==="available"&&item.monthlyUnitCents!==null?money(item.monthlyUnitCents)+"/mês":"Indisponível"}</em>
     </label>)}</div>
     {!offers.length&&<InlineStatus tone="warning">Não existem planos publicados para contratação.</InlineStatus>}
     {!quote&&<ActionBar><ActionButton busy={busy} disabled={!selected} onClick={()=>void makeQuote()}>Conferir valores e condições <ArrowRight size={16}/></ActionButton></ActionBar>}
    </Panel>}
    {quote&&<Panel title="Confira sua contratação" description="Esta cotação foi emitida pelo servidor e não é um comprovante de pagamento.">
      <ul className="commercial-quote-list">{quote.items.map(row=><li key={row.offerId}><span>{commercialOfferName(row.code)} · {row.quantity} unidade</span><strong>{money(row.lineCents)}</strong></li>)}</ul>
      <div className="commercial-summary"><div><span>Mensalidade consolidada</span><strong>{money(quote.monthlyTotalCents)}</strong></div><div><span>Cotação válida até</span><strong>{shortDate(quote.expiresOn)}</strong></div><div><span>Pagamento agora</span><strong>{money(quote.terms.chargeCents)}</strong></div></div>
      <p>Ao confirmar, você solicita a contratação nos termos exibidos. O acesso dependerá da confirmação financeira ou da concessão legítima de cortesia.</p>
      <ActionBar><ActionButton busy={busy} onClick={()=>void confirmQuote()}><ShieldCheck size={16}/> Confirmar contratação</ActionButton><ActionButton variant="secondary" disabled={busy} onClick={()=>{setQuote(null);setSelected("");operation.current="";}}>Alterar seleção</ActionButton></ActionBar>
    </Panel>}
   </>}
  </div>
 </RemoteSettingsShell>;
}
