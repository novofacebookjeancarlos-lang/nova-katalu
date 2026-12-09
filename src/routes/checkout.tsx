import {createFileRoute} from "@tanstack/react-router";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {ArrowRight,RefreshCw,ShieldCheck} from "lucide-react";
import {browserDb} from "../lib/supabase";
import {publicStoreDomain,resolveHost,normalizeStoreSlug,validNewStoreSlug} from "../lib/host-routing";
import {PublicPlans} from "../features/platform-subscription/public-plans";
import {RemoteSettingsShell} from "../components/remote-settings-shell";
import {ActionButton,InlineStatus,Panel} from "../ui/vitrina/primitives";
import {ActionBar} from "../ui/vitrina/primitives";
import {catalog,commercialError,quote as requestQuote,accept as acceptQuote,state as requestState,startTrial,cancelTrialBilling,ensureNamedStore} from "../features/commercial-ui/client";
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
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const [error,setError]=useState(""),[pending,setPending]=useState(false);
 const [addressRequired,setAddressRequired]=useState(false),[newSlug,setNewSlug]=useState("");
 const [acceptedId,setAcceptedId]=useState<string|null>(null);
 const [billingName,setBillingName]=useState(""),[cpfCnpj,setCpfCnpj]=useState("");
 const [cancelConfirm,setCancelConfirm]=useState(false);
 const trialReady=billingName.trim().length>=3&&[11,14].includes(cpfCnpj.replace(/\D/g,"").length);
 const trialIdentity={billingName,cpfCnpj};
 const [acceptedQuote,setAcceptedQuote]=useState<CommercialQuote|null>(null);
 const reload=useCallback(async()=>{
  if(!db){setError("Não foi possível verificar sua sessão. Entre novamente na conta.");setLoading(false);return;}
  setLoading(true);setError("");
  try{const [items,current,auth]=await Promise.all([catalog(db),requestState(db),db.auth.getSession()]);
   setAddressRequired(false);
   const plans=publicBasePlans(items);
   setOffers(plans);setRights(current);
   if(current.allowed){setAcceptedId(null);setAcceptedQuote(null);setPending(false);}
   const fullName=auth.data.session?.user.user_metadata?.full_name;
   if(typeof fullName==="string")setBillingName(previous=>previous||fullName);
   const desired=auth.data.session?.user.user_metadata?.signup_plan;
   setSelected(existing=>plans.some(x=>x.offerId===existing&&x.state==="available")?existing:plans.find(x=>x.mode===desired&&x.state==="available")?.offerId??"");
  }catch(cause){setRights(null);setOffers([]);const message=commercialError(cause);setAddressRequired(message==="Escolha outro endereço para sua loja.");setError(message);}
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
 async function activateTrial(operationId:string){
  if(!db||!trialReady)throw Error("TRIAL_IDENTITY_REQUIRED");
  await startTrial(db,operationId,trialIdentity);
  const verified=await requestState(db);
  if(!verified.allowed||verified.source!=="trial"||!verified.panelAllowed||!verified.trialBilling||verified.trialBilling.operationId!==operationId||verified.trialBilling.cancelled)throw Error("COMMERCIAL_TRIAL_UNCONFIRMED");
  setRights(verified);setAcceptedId(null);setAcceptedQuote(null);setPending(false);setQuote(null);setCpfCnpj("");
 }
 async function confirmQuote(){
  if(!db||!quote||busy||!operation.current||pending||(rights?.trialEligible&&!trialReady))return;
  setBusy(true);setError("");
  try{await acceptQuote(db,quote,operation.current);
   // Accepted operation is NOT evidence of settled payment or activated entitlement.
   setPending(true);setAcceptedId(operation.current);setAcceptedQuote(quote);setQuote(null);
   if(rights?.trialEligible)await activateTrial(operation.current);else await reload();
  }catch(cause){await reload();setError(commercialError(cause));}
  finally{setBusy(false);}
 }
 async function startFreeTrial(operationId:string){
  if(!db||busy||!trialReady||rights?.trialOffer?.operationId!==operationId)return;
  setBusy(true);setError("");
  try{
   await activateTrial(operationId);
  }catch(cause){setError(commercialError(cause));}
  finally{setBusy(false);}
 }
 async function cancelFutureCharge(){
  if(!db||busy||!rights?.trialBilling?.canCancel||!cancelConfirm)return;
  setBusy(true);setError("");
  try{await cancelTrialBilling(db,rights.trialBilling.operationId);setCancelConfirm(false);await reload();}
  catch(cause){setError(commercialError(cause));}finally{setBusy(false);}
 }
 const trialForm=<div className="form-grid">
  <label>Nome completo ou razão social<input name="billingName" autoComplete="name" value={billingName} maxLength={120} disabled={busy} onChange={e=>setBillingName(e.target.value)}/></label>
  <label>CPF ou CNPJ<input name="cpfCnpj" inputMode="numeric" autoComplete="off" value={cpfCnpj} maxLength={18} disabled={busy} onChange={e=>setCpfCnpj(e.target.value)}/></label>
  <p>Dados usados apenas para cadastrar o pagador no Asaas e emitir a cobrança após o teste. Nenhum cartão ou pagamento é solicitado agora.</p>
 </div>;
 async function chooseAddress(){
  if(!db||busy||!validNewStoreSlug(newSlug))return;
  setBusy(true);setError("");
  try{await ensureNamedStore(db,newSlug);await reload();}
  catch(cause){setError(commercialError(cause));}finally{setBusy(false);}
 }
 const stage=checkoutStage(rights,!!quote,!!acceptedId&&acceptedQuote?.terms.operationKind==="initial");
 if(addressRequired)return <RemoteSettingsShell title="Escolha seu endereço" subtitle="O endereço anterior não está disponível. Escolha outro para continuar com seu plano."><div className="commercial-account"><Panel title="Endereço da sua loja" description="Este será o endereço público da sua vitrine."><form onSubmit={e=>{e.preventDefault();void chooseAddress();}}><div className="form-grid"><label>Endereço da loja<input autoComplete="off" value={newSlug} onChange={e=>setNewSlug(normalizeStoreSlug(e.target.value))} minLength={3} maxLength={32} required/></label><p>{newSlug||"minhaloja"}.{publicStoreDomain}</p></div>{error&&<InlineStatus tone="danger">{error}</InlineStatus>}<ActionBar><ActionButton type="submit" busy={busy} disabled={!validNewStoreSlug(newSlug)}>Salvar endereço e continuar <ArrowRight size={16}/></ActionButton></ActionBar></form></Panel></div></RemoteSettingsShell>;
 if(stage!=="account"){
  const operations=rights?.pendingOperations?.filter(op=>op.kind==="initial")??[];
  const initialOperations=operations.length?operations:acceptedId?[{operationId:acceptedId}]:[];
  const trialOffer=rights?.trialOffer;
  const offerTrial=stage==="payment"&&trialOffer&&initialOperations.some(op=>op.operationId===trialOffer.operationId);
  return <InitialCheckout stage={stage} offers={offers} selected={selected} quote={stage==="payment"?acceptedQuote:quote} loading={loading} busy={busy} error={error}
    onSelect={id=>{setSelected(id);setError("");}} onQuote={()=>void makeQuote()} onConfirm={()=>void confirmQuote()}
    onBack={()=>{setQuote(null);operation.current="";}} onReload={()=>void reload()}
    payment={offerTrial&&trialOffer?<Panel title={`Teste grátis por ${trialOffer.days} dias`} description="Confirme os dados do pagador. A primeira cobrança Pix será emitida no fim do teste, salvo cancelamento antes do vencimento. Nenhum pagamento agora.">
      {trialForm}<ActionBar><ActionButton busy={busy} disabled={!trialReady} onClick={()=>void startFreeTrial(trialOffer.operationId)}>Começar teste grátis <ArrowRight size={16}/></ActionButton></ActionBar>
    </Panel>:db&&initialOperations.length?initialOperations.map(op=><OperationPayment key={op.operationId} db={db} operationId={op.operationId} initial prepared={rights?.trialBilling?.operationId===op.operationId} onRefresh={()=>void reload()}/>):null}
    trialChoice={!!offerTrial} trialFlow={rights?.trialEligible===true&&stage!=="payment"} trialReady={trialReady} trialForm={trialForm}/>;
 }
 return <RemoteSettingsShell title="Meu plano" subtitle="Confira seu acesso, limites e pagamentos em um só lugar.">
  <div className="commercial-account">
   
   {!db&&<InlineStatus tone="danger">Conexão indisponível. Faça login novamente para contratar.</InlineStatus>}
   {error&&<InlineStatus tone="danger">{error} <ActionButton variant="secondary" onClick={()=>void reload()}><RefreshCw size={15}/> Atualizar</ActionButton></InlineStatus>}
   {loading&&<p role="status" className="vt-loading-block">Conferindo sua assinatura e os planos publicados…</p>}
   {!loading&&rights&&<>
    <PlanOverview rights={rights} onRefresh={()=>void reload()} busy={busy}/>
    {pending&&<InlineStatus tone="warning">Solicitação registrada. Aguarde a confirmação do pagamento antes de tentar outra contratação.</InlineStatus>}
    {rights.allowed&&rights.source!=="paid"&&rights.source!=="trial"&&<Panel title="Preços dos planos atuais" description="Valores para novas assinaturas. Consultar os preços não altera seu acesso nem gera cobrança.">
      <div className="commercial-plan-grid">{offers.filter(item=>item.state==="available"&&item.monthlyUnitCents!==null).map(item=><article key={item.code} className="commercial-plan-card">
       <div className="commercial-plan-card-top"><h3>{item.name}</h3></div>
       <div className="commercial-plan-price"><strong>{money(item.monthlyUnitCents!)}</strong><span>/ mês</span></div>
       <p>{item.products} produtos · {item.photosPerProduct} fotos por produto</p>
       <p>{item.mode==="storefront"?"Checkout online":"Pedidos pelo WhatsApp"}</p>
      </article>)}</div>
    </Panel>}
    {rights.source==="trial"&&rights.trialBilling&&<Panel title="Seu teste grátis" description={rights.trialBilling.cancelled?"A cobrança futura foi cancelada. Seu acesso gratuito continua até o fim do teste.":"Nenhum pagamento foi realizado. A primeira cobrança será emitida automaticamente após o teste."}>
      <div className="commercial-summary"><div><span>Primeira mensalidade</span><strong>{money(rights.trialBilling.monthlyCents)}</strong></div><div><span>{rights.trialBilling.cancelled?"Teste termina em":"Primeira cobrança em"}</span><strong>{shortDate(rights.trialBilling.dueOn)}</strong></div></div>
      {rights.trialBilling.canCancel&&<><ActionButton variant="secondary" disabled={busy} onClick={()=>setCancelConfirm(v=>!v)}>Cancelar cobrança futura</ActionButton>{cancelConfirm&&<><p>Seu teste continua até a data de término. Nenhuma cobrança será gerada automaticamente.</p><ActionBar><ActionButton busy={busy} onClick={()=>void cancelFutureCharge()}>Confirmar cancelamento</ActionButton><ActionButton variant="secondary" disabled={busy} onClick={()=>setCancelConfirm(false)}>Voltar</ActionButton></ActionBar></>}</>}
    </Panel>}
    {db&&rights.subscriptionId&&rights.source!=="trial"&&<MerchantFinancePanel db={db} subscriptionId={rights.subscriptionId} paid={rights.allowed&&rights.source==="paid"} onRefresh={()=>void reload()}/>}
    {db&&rights.source!=="trial"&&(rights.pendingOperations?.length||acceptedId)?<>{(rights.pendingOperations?.length?rights.pendingOperations:[{operationId:acceptedId!,kind:"initial",state:"pending",scheduledFor:null,validUntil:null}]).map(op=><OperationPayment key={op.operationId} db={db} operationId={op.operationId} initial={op.kind==="initial"} onRefresh={()=>void reload()}/>)}</>:null}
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
