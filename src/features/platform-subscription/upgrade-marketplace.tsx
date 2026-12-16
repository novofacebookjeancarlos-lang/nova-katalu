import {useCallback,useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {RefreshCw,ArrowUpRight,ArrowRight} from "lucide-react";
import { ResourceIcon } from "./resource-icon";
import {UiIsland,PageHeader,Button as ActionButton,InlineNotice as InlineStatus,Card as Panel,Badge as StatusBadge,Field,Input,Choice,Skeleton} from "../../ui";
import {catalog,commercialError,state as commercialState,quote as requestQuote,accept,merchantFinance} from "../commercial-ui/client";
import {PlanOverview} from "../commercial-ui/plan-overview";
import {OperationPayment} from "../commercial-ui/operation-payment";
import {money,shortDate,commercialOfferName,type CommercialOffer,type CommercialState,type CommercialQuote,type MerchantFinance,isScheduledOperation,addonChangeSchedule,validAddonQuantity,buildAddonBasket,addonQuantityLimit} from "../commercial-ui/contracts";
import {BulkWorkspace} from "../bulk-ai/bulk-workspace";
import {GoogleFeedWorkspace} from "../google-feed/feed-workspace";
import {ErpWorkspace} from "../erp-export/export-workspace";
import {DomainSettings} from "../custom-domain/domain-settings";
import {upgrades} from "./upgrade-catalog";
import {isFeatureVisible,isPaidExpansionVisible} from "../../lib/product-scope";
import type {UpgradeKind} from "./upgrade-policy";

/** Turbine always reads Adão's published catalog and signed access. No old addon invoices. */
export function UpgradeMarketplace({db,selected}:{db:SupabaseClient;selected?:UpgradeKind}){
 const [offers,setOffers]=useState<CommercialOffer[]>([]),[rights,setRights]=useState<CommercialState|null>(null);
 const [busy,setBusy]=useState(false),[quote,setQuote]=useState<CommercialQuote|null>(null),[schedule,setSchedule]=useState(false),[acceptedId,setAcceptedId]=useState<string|null>(null),[operationId,setOperationId]=useState("");
 const [finance,setFinance]=useState<MerchantFinance|null>(null);
 const [changes,setChanges]=useState<Record<string,{offer:CommercialOffer;quantity:number}>>({});
 const [loading,setLoading]=useState(true),[error,setError]=useState("");
 const reload=useCallback(async()=>{setLoading(true);setError("");try{
  const [items,access]=await Promise.all([catalog(db),commercialState(db)]);
  setOffers(items);setRights(access);
  setFinance(null);
  if(access.subscriptionId){const snapshot=await merchantFinance(db);if(snapshot.subscriptionId!==access.subscriptionId)throw Error('COMMERCIAL_FINANCE_SCOPE');setFinance(snapshot);}
 }catch(e){setRights(null);setOffers([]);setFinance(null);setError(commercialError(e));}finally{setLoading(false);}},[db]);
 useEffect(()=>{if(!selected)void reload();},[reload,selected]);
 const shown=offers.filter(isPaidExpansionVisible);
 const prior=(item:CommercialOffer)=>rights?.projectedItems?.filter(x=>x.code===item.code).reduce((n,x)=>n+x.quantity,0)??0;
 const qty=(item:CommercialOffer)=>changes[item.code]?.quantity??prior(item);
 const canEdit=!!rights?.allowed&&rights.source==="paid"&&!!finance&&!finance.cancellation&&!rights.pendingOperations?.length;
 const dirty=Object.values(changes).some(c=>c.quantity!==prior(c.offer));
 const valid=Object.values(changes).every(c=>c.quantity===prior(c.offer)||validAddonQuantity(c.quantity,addonQuantityLimit(c.offer,rights?.projectedItems)));
 const reductionScheduled=addonChangeSchedule(rights?.projectedItems,Object.fromEntries(Object.entries(changes).map(([code,c])=>[code,c.quantity])),false);
 const changeQuantity=(item:CommercialOffer,value:number)=>{setChanges(prev=>({...prev,[item.code]:{offer:item,quantity:value}}));setQuote(null);setError("");};
 const preview=shown.map(item=>({item,quantity:qty(item),price:rights?.projectedItems?.find(x=>x.code===item.code)?.monthlyUnitCents??item.monthlyUnitCents}));
 const previewValid=preview.every(x=>Number.isSafeInteger(x.quantity)&&x.quantity>=0&&(x.quantity===0||x.price!==null));
 const baseAndOther=rights?.projectedItems?.filter(x=>!shown.some(o=>o.code===x.code)).reduce((n,x)=>n+x.quantity*x.monthlyUnitCents,0)??null;
 const monthlyPreview=previewValid&&baseAndOther!==null?baseAndOther+preview.reduce((n,x)=>n+x.quantity*(x.price??0),0):null;
 async function makeQuote(){
  if(!rights||!canEdit||busy||!rights.projectedItems?.length||!dirty||!valid)return;
  setBusy(true);setError("");setQuote(null);
  try{
   const edits=Object.fromEntries(Object.entries(changes).filter(([,c])=>c.quantity!==prior(c.offer)));
   const basket=buildAddonBasket(rights.projectedItems,offers,edits);
   const result=await requestQuote(db,basket,(schedule||reductionScheduled)?"next_renewal":"immediate");
   setQuote(result);setOperationId(crypto.randomUUID());
  }catch(e){setError(commercialError(e));}finally{setBusy(false);}
 }
 async function confirm(){
  if(!quote||busy||!operationId)return;setBusy(true);setError("");
  try{await accept(db,quote,operationId);setAcceptedId(quote.terms.chargeCents>0?operationId:null);setQuote(null);setChanges({});setSchedule(false);await reload();}
  catch(e){setError(commercialError(e));}finally{setBusy(false);}
 }
 const resource=upgrades.find(item=>item.kind===selected&&isFeatureVisible(item.kind));
 if(resource)return <section className="sc-merchant-feature" aria-label={resource.title}>
   <UiIsland><PageHeader title={resource.title} action={<a className="ui-button" data-variant="secondary" href="/painel?secao=upgrades">Voltar para Turbine seu plano</a>}/></UiIsland>
   {resource.kind==="bulk_ai"&&<BulkWorkspace db={db}/>}
   {resource.kind==="google_feed"&&<GoogleFeedWorkspace db={db}/>}
   {resource.kind==="erp_export"&&<ErpWorkspace db={db}/>}
   {resource.kind==="domain"&&<DomainSettings db={db}/>}
 </section>;
 return <section className="sc-merchant-feature" aria-label="Turbine seu plano"><UiIsland><div className="pt-stack"><PageHeader title="Turbine seu plano" description="Aumente o limite de produtos e fotos com uma única mensalidade. Nenhum valor é cobrado nesta página sem a confirmação do contrato."/>
  <div className="pt-workspace-actions"><ActionButton variant="secondary" disabled={loading} onClick={()=>void reload()}><RefreshCw size={15}/> Atualizar</ActionButton><a className="ui-button" data-variant="secondary" href="/checkout">Ver meu plano <ArrowUpRight size={15}/></a></div>
  {loading&&<Skeleton label="Consultando recursos contratados"/>}
  {error&&<InlineStatus tone="danger">{error}</InlineStatus>}
  </div></UiIsland>
  {!loading&&rights&&<>
   <PlanOverview rights={rights}/><UiIsland><div className="pt-stack">
   <Panel title="Aumentar capacidade" description="Escolha apenas o que sua loja precisa. Você continua com uma única assinatura.">
    <div className="pt-form-grid">{shown.map(item=><article key={item.code} className="pt-feature-panel">
      <div className="pt-feature-toolbar"><ResourceIcon foundation code={item.code} kind={item.kind}/><StatusBadge tone={item.state==="available"?"success":"warning"}>{item.state==="available"?"Disponível":"Ainda não disponível"}</StatusBadge></div>
      <div className="pt-account-copy"><h3>{item.name}</h3><p>{item.products>0?`Cada pacote libera mais ${item.products} produtos.`:`Cada pacote libera mais ${item.photosPerProduct} fotos por produto.`}</p></div>
      <div className="pt-account-price" data-configured={item.kind==="consumption"||item.state==="available"&&item.monthlyUnitCents!==null}><span>Por pacote</span><strong>{item.kind==="consumption"?"Consumo pré-pago, sem mensalidade":item.state==="available"&&item.monthlyUnitCents!==null?money(item.monthlyUnitCents)+" / mês":"Ainda sem preço"}</strong></div>
      <Field label="Quantidade de pacotes"><Input type="number" min={0} max={addonQuantityLimit(item,rights.projectedItems)} step={1} inputMode="numeric" value={Number.isFinite(qty(item))?qty(item):""}
        disabled={busy||!!quote||!canEdit||addonQuantityLimit(item,rights.projectedItems)<1||!(item.mode==="any"||item.mode===rights.mode)}
        onChange={e=>changeQuantity(item,e.target.value===""?NaN:Number(e.target.value))}/></Field>
      <p>Já contratados: {prior(item)} pacote(s). {Number.isSafeInteger(qty(item))&&qty(item)>=0?`Seleção: +${qty(item)*(item.products||item.photosPerProduct)} ${item.products?"produtos":"fotos por produto"}.`:"Informe uma quantidade inteira."}</p>
      {addonQuantityLimit(item,rights.projectedItems)<item.maxQuantity&&prior(item)>0&&<InlineStatus tone="info">Seu preço contratado está preservado. Novas unidades dependem de uma oferta compatível.</InlineStatus>}
     </article>)}</div>
     {!shown.length&&<p role="status">Nenhum pacote de capacidade está publicado no momento.</p>}
   </Panel>
   {rights.source==="lifetime"&&<InlineStatus tone="info">Seu acesso vitalício está preservado. A contratação de adicionais para este tipo de acesso ainda não está disponível.</InlineStatus>}
   {rights.source==="courtesy"&&<InlineStatus tone="info">Seu acesso por cortesia permanece vigente. A contratação de adicionais requer uma assinatura paga.</InlineStatus>}
   {rights.source==="trial"&&<InlineStatus tone="info">A cortesia do plano-base permanece vigente. A contratação de adicionais durante a cortesia depende das condições comerciais.</InlineStatus>}
   {canEdit&&<Panel title="Resumo do upgrade" description="Escolha produtos, fotos ou os dois juntos. Zero mantém o plano sem aquele adicional ou solicita a remoção do pacote existente na renovação.">
    <ul className="pt-account-lines">{preview.map(({item,quantity,price})=><li key={item.code}><span>{item.name} · {Number.isFinite(quantity)?quantity:"—"} pacote(s)</span><strong>{price!==null&&Number.isSafeInteger(quantity)&&quantity>=0?money(price*quantity)+"/mês":"—"}</strong></li>)}</ul>
    <div className="pt-account-summary"><div><span>Nova mensalidade estimada</span><strong>{monthlyPreview===null?"—":money(monthlyPreview)}</strong></div></div>
    <Choice checked={schedule||reductionScheduled} disabled={!!quote||busy||reductionScheduled} onChange={e=>setSchedule(e.target.checked)} label="Ativar na próxima renovação"/>
    <p>O valor final será confirmado pelo servidor. Se o pagamento proporcional for inferior ao mínimo do Asaas, escolha a próxima renovação.</p>
    {reductionScheduled&&<InlineStatus tone="info">Reduções entram em vigor na renovação. Os limites pagos permanecem até lá.</InlineStatus>}
    {!quote&&<ActionButton variant="primary" busy={busy} disabled={!dirty||!valid||!rights.projectedItems?.length} onClick={()=>void makeQuote()}>Conferir valores <ArrowRight size={16}/></ActionButton>}
    {quote&&<><ul className="pt-account-lines">{quote.items.map(row=><li key={row.offerId}>{commercialOfferName(row.code)} · {row.quantity} <strong>{money(row.lineCents)}</strong></li>)}</ul><div className="pt-account-summary"><div><span>Pagamento agora</span><strong>{money(quote.terms.chargeCents)}</strong></div><div><span>Nova mensalidade</span><strong>{money(quote.monthlyTotalCents)}</strong></div><div><span>Ativação</span><strong>{shortDate(quote.terms.activationOn)}</strong></div></div><ActionButton variant="primary" busy={busy} onClick={()=>void confirm()}>Confirmar alteração</ActionButton></>}
    {(dirty||quote)&&<ActionButton variant="secondary" disabled={busy} onClick={()=>{setQuote(null);setChanges({});setSchedule(false);}}>Limpar seleção</ActionButton>}
   </Panel>}
   {rights.allowed&&rights.source==="paid"&&!canEdit&&<InlineStatus tone="info">Consulte as operações e cobranças pendentes antes de solicitar outro upgrade.</InlineStatus>}
   </div></UiIsland>
   {(finance?.operations??[]).filter(op=>op.kind!=="initial"&&!isScheduledOperation(op)).map(op=><OperationPayment key={op.operationId} db={db} operationId={op.operationId} initial={false} onRefresh={()=>void reload()}/>)}
   {acceptedId&&(!finance||finance.operations.some(x=>x.operationId===acceptedId))&&!finance?.operations.some(x=>x.operationId===acceptedId)&&<OperationPayment db={db} operationId={acceptedId} initial={false} onRefresh={()=>void reload()}/>}
   {(finance?.operations??[]).filter(isScheduledOperation).map(op=><UiIsland key={op.operationId}><InlineStatus tone="info">Alteração agendada: {shortDate(op.scheduledFor)}. Direitos sujeitos à confirmação financeira.</InlineStatus></UiIsland>)}
  </>}
 </section>;
}
