import {useCallback,useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ActionButton,InlineStatus,Panel,StatusBadge} from "../../ui/vitrina/primitives";
import {money,shortDate,type CommercialState} from "../commercial-ui/contracts";
import {RefreshCw} from "lucide-react";

type ControlProjection={state?:unknown};
/** Store entitlement is read from the privileged commercial Control boundary only. */
export function StoreContract({db,storeId}:{db:SupabaseClient;storeId:string}){
 const [state,setState]=useState<CommercialState|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true);
 const reload=useCallback(async()=>{setLoading(true);setError("");try{
  const {data}=await db.auth.getSession();if(!data.session)throw Error("NO_SESSION");
  const res=await fetch("/api/control/commercial?store="+encodeURIComponent(storeId),{cache:"no-store",headers:{Authorization:"Bearer "+data.session.access_token}});
  if(!res.ok)throw Error("CONTROL_COMMERCE_UNAVAILABLE");
  const response=await res.json() as ControlProjection;
  const r=response.state;if(!r||typeof r!=="object"||Array.isArray(r)||!("allowed" in r)||typeof r.allowed!=="boolean")throw Error("CONTROL_STATE_INVALID");
  setState(r as CommercialState);
 }catch{setError("Não foi possível confirmar este contrato pelo núcleo comercial. Não altere cobranças ou concessões sem consultar a autoridade definitiva.");setState(null);}finally{setLoading(false);}},[db,storeId]);
 useEffect(()=>{void reload();},[reload]);
 return <Panel title="Contrato e direitos" description="Resumo confirmado pelo motor comercial, isolado por loja.">
  {loading&&<p role="status" className="vt-loading-block">Consultando direitos da loja…</p>}
  {error&&<InlineStatus tone="danger">{error}</InlineStatus>}
  {state&&<><div className="commercial-summary">
    <div><span>Modalidade</span><strong>{state.mode==="catalog"?"Catálogo":state.mode==="storefront"?"Loja virtual":"A confirmar"}</strong></div>
    <div><span>Mensalidade consolidada</span><strong>{typeof state.monthlyTotalCents==="number"?money(state.monthlyTotalCents):"Sem dados"}</strong></div>
    <div><span>Próximo vencimento</span><strong>{shortDate(state.nextDueOn)}</strong></div>
    <div><span>Produtos</span><strong>{state.productsUsed??"—"} / {state.limits?.products??"—"}</strong></div>
    <div><span>Fotos por produto</span><strong>{state.limits?.photos_per_product??"—"}</strong></div>
    <div><span>Serviços ativos</span><strong>{state.services?.length??0}</strong></div>
   </div><div className="commercial-action-bar"><StatusBadge tone={state.allowed?"success":"warning"}>{state.allowed?"Direitos vigentes":"Sem acesso vigente"}</StatusBadge></div></>}
  <div className="commercial-action-bar"><ActionButton variant="secondary" onClick={()=>void reload()} disabled={loading}><RefreshCw size={15}/> Atualizar contrato</ActionButton></div>
  <InlineStatus tone="info">Concessões, alterações e cancelamentos precisam ser validados pelo servidor. Este painel não modifica direitos nem gera cobranças.</InlineStatus>
 </Panel>;
}
export function CanonicalFinancePending(){
 return <Panel title="Financeiro consolidado" description="A nova Katáluu utiliza uma assinatura por loja com mensalidade e itens consolidados.">
  <InlineStatus tone="warning">A apresentação de mensalidades, reconciliação, recargas e estornos aguarda o contrato definitivo de consulta do Roberto. Para evitar dados incorretos, a visão financeira antiga não é apresentada neste módulo.</InlineStatus>
  <p>Os eventos financeiros continuam protegidos pela autoridade transacional. Nenhuma cobrança ou situação paga é presumida pelo navegador.</p>
 </Panel>;
}
