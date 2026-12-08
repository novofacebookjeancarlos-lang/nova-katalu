import {createFileRoute} from "@tanstack/react-router";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {ArrowRight,RefreshCw,ShieldCheck} from "lucide-react";
import {browserDb} from "../lib/supabase";
import {publicStoreDomain,resolveHost} from "../lib/host-routing";
import {PublicPlans} from "../features/platform-subscription/public-plans";
import {RemoteSettingsShell} from "../components/remote-settings-shell";
import {ActionButton,InlineStatus,Panel} from "../ui/vitrina/primitives";
import {ActionBar} from "../ui/vitrina/primitives";
import {catalog,commercialError,quote as requestQuote,accept as acceptQuote,state as requestState} from "../features/commercial-ui/client";
import {MerchantFinancePanel} from "../features/commercial-ui/merchant-finance";
import {OperationPayment} from "../features/commercial-ui/operation-payment";
import {InitialCheckout} from "../features/commercial-ui/initial-checkout";
import {PlanOverview} from "../features/commercial-ui/plan-overview";
import {checkoutStage} from "../features/commercial-ui/checkout-stage";
import {money,shortDate,commercialOfferName,publicBasePlans,type CommercialOffer,type CommercialQuote,type CommercialState} from "../features/commercial-ui/contracts";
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
 const awaitingInitialPayment=useRef(false);
 const [paymentConfirmed,setPaymentConfirmed]=useState(false);
 const applyRights=useCallback((current:CommercialState)=>{
  setRights(current);
  if(current.allowed){
   if(awaitingInitialPayment.current&&current.source==="paid")setPaymentConfirmed(true);
   setAcceptedId(null);setAcceptedQuote(null);setPending(false);
  }
 },[]);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const [error,setError]=useState(""),[pending,setPending]=useState(false);
 const [acceptedId,setAcceptedId]=useState<string|null>(null);
 const [acceptedQuote,setAcceptedQuote]=useState<CommercialQuote|null>(null);
 const reload=useCallback(async()=>{
  if(!db){setError("Não foi possível verificar sua sessão. Entre novamente na conta.");setLoading(false);return;}
  setLoading(true);setError("");
  try{const [items,current,auth]=await Promise.all([catalog(db),requestState(db),db.auth.getSession()]);
   const plans=publicBasePlans(items);
   setOffers(plans);applyRights(current);
   const desired=auth.data.session?.user.user_metadata?.signup_plan;
   setSelected(existing=>plans.some(x=>x.offerId===existing&&x.state==="available")?existing:plans.find(x=>x.mode===desired&&x.state==="available")?.offerId??"");
  }catch(cause){setRights(null);setOffers([]);setError(commercialError(cause));}
  finally{setLoading(false);}
 },[db,applyRights]);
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
   if(quote.terms.operationKind==="initial")awaitingInitialPayment.current=true;
   setPending(true);setAcceptedId(operation.current);setAcceptedQuote(quote);setQuote(null);await reload();
  }catch(cause){setError(commercialError(cause));}
  finally{setBusy(false);}
 }
 const stage=checkoutStage(rights,!!quote,!!acceptedId&&acceptedQuote?.terms.operationKind==="initial");
 useEffect(()=>{
  if(!db||stage!=="payment")return;
  awaitingInitialPayment.current=true;
  let stopped=false;
  let timer:number;
  const check=async()=>{
   if(document.visibilityState==="visible"){
    try{
     const current=await requestState(db);
     if(!stopped&&current.allowed&&current.source==="paid")applyRights(current);
    }catch{
     // Keep the current Pix visible during transient reconciliation failures.
    }
   }
   if(!stopped)timer=window.setTimeout(check,2000);
  };
  timer=window.setTimeout(check,2000);
  return ()=>{stopped=true;window.clearTimeout(timer);};
 },[db,stage,applyRights]);
 useEffect(()=>{
  if(!paymentConfirmed)return;
  const timer=window.setTimeout(()=>window.location.replace("/painel"),1000);
  return ()=>window.clearTimeout(timer);
 },[paymentConfirmed]);
 if(paymentConfirmed)return <main className="commercial-account">
  <Panel title="Pagamento confirmado" description="Sua assinatura está ativa. Estamos abrindo seu painel.">
   <a href="/painel">Ir para meu painel</a>
  </Panel>
 </main>;
 if(stage!=="account"){
  const operations=rights?.pendingOperations?.filter(op=>op.kind==="initial")??[];
  const initialOperations=operations.length?operations:acceptedId?[{operationId:acceptedId}]:[];
  return <InitialCheckout stage={stage} offers={offers} selected={selected} quote={stage==="payment"?acceptedQuote:quote} loading={loading} busy={busy} error={error}
    onSelect={id=>{setSelected(id);setError("");}} onQuote={()=>void makeQuote()} onConfirm={()=>void confirmQuote()}
    onBack={()=>{setQuote(null);operation.current="";}} onReload={()=>void reload()}
    payment={db&&initialOperations.length?initialOperations.map(op=><OperationPayment key={op.operationId} db={db} operationId={op.operationId} initial onRefresh={()=>void reload()}/>):null}/>;
 }
 return <RemoteSettingsShell title="Meu plano" subtitle="Confira seu acesso, limites e pagamentos em um só lugar.">
  <div className="commercial-account">
   
   {!db&&<InlineStatus tone="danger">Conexão indisponível. Faça login novamente para contratar.</InlineStatus>}
   {error&&<InlineStatus tone="danger">{error} <ActionButton variant="secondary" onClick={()=>void reload()}><RefreshCw size={15}/> Atualizar</ActionButton></InlineStatus>}
   {loading&&<p role="status" className="vt-loading-block">Conferindo sua assinatura e os planos publicados…</p>}
   {!loading&&rights&&<>
    <PlanOverview rights={rights} onRefresh={()=>void reload()} busy={busy}/>
    {pending&&<InlineStatus tone="warning">Solicitação registrada. Aguarde a confirmação do pagamento antes de tentar outra contratação.</InlineStatus>}
    {rights.allowed&&rights.source!=="paid"&&<Panel title="Preços dos planos atuais" description="Valores para novas assinaturas. Consultar os preços não altera seu acesso nem gera cobrança.">
      <div className="commercial-plan-grid">{offers.filter(item=>item.state==="available"&&item.monthlyUnitCents!==null).map(item=><article key={item.code} className="commercial-plan-card">
       <div className="commercial-plan-card-top"><h3>{item.name}</h3></div>
       <div className="commercial-plan-price"><strong>{money(item.monthlyUnitCents!)}</strong><span>/ mês</span></div>
       <p>{item.products} produtos · {item.photosPerProduct} fotos por produto</p>
       <p>{item.mode==="storefront"?"Checkout online":"Pedidos pelo WhatsApp"}</p>
      </article>)}</div>
    </Panel>}
    {db&&rights.subscriptionId&&<MerchantFinancePanel db={db} subscriptionId={rights.subscriptionId} paid={rights.allowed&&rights.source==="paid"} onRefresh={()=>void reload()}/>}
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
