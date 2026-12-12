import {useCallback,useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ActionButton,InlineStatus,Panel,StatusBadge} from "../../ui/vitrina/primitives";
import {money,shortDate,parseCommercialState,type CommercialState} from "../commercial-ui/contracts";
import {RefreshCw} from "lucide-react";

type ControlProjection={state?:unknown;lifetime?:{mode:"catalog"|"storefront"|null;status:string}};
/** Store entitlement is read from the privileged commercial Control boundary only. */
export function StoreContract({db,storeId}:{db:SupabaseClient;storeId:string}){
 const [lifetime,setLifetime]=useState<ControlProjection["lifetime"]>(),[approving,setApproving]=useState(false),[reason,setReason]=useState("");
 const [state,setState]=useState<CommercialState|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true);
 const reload=useCallback(async()=>{setLoading(true);setError("");try{
  const {data}=await db.auth.getSession();if(!data.session)throw Error("NO_SESSION");
  const res=await fetch("/api/control/commercial?store="+encodeURIComponent(storeId),{cache:"no-store",headers:{Authorization:"Bearer "+data.session.access_token}});
  if(!res.ok)throw Error("CONTROL_COMMERCE_UNAVAILABLE");
  const response=await res.json() as ControlProjection;
  setState(parseCommercialState(response));setLifetime(response.lifetime);
 }catch{setError("Não foi possível confirmar este contrato pelo núcleo comercial. Não altere cobranças ou concessões sem consultar a autoridade definitiva.");setState(null);}finally{setLoading(false);}},[db,storeId]);
 useEffect(()=>{void reload();},[reload]);
 async function approve(){
  if(approving||lifetime?.status!=="pending"||reason.trim().length<8)return;
  setApproving(true);setError("");
  try{const {data}=await db.auth.getSession();if(!data.session)throw Error("NO_SESSION");
   const res=await fetch("/api/control/commercial",{method:"POST",headers:{Authorization:"Bearer "+data.session.access_token,"Content-Type":"application/json"},body:JSON.stringify({action:"lifetimeApprove",storeId,reason:reason.trim()})});
   const result=await res.json();if(!res.ok||typeof result.grantId!=="string")throw Error("APPROVAL_UNCONFIRMED");
   setReason("");await reload();
  }catch{setError("Não foi possível confirmar a liberação. Atualize e tente novamente.");}finally{setApproving(false);}
 }
 return <Panel title="Contrato e direitos" description="Resumo confirmado pelo motor comercial, isolado por loja.">
  {loading&&<p role="status" className="vt-loading-block">Consultando direitos da loja…</p>}
  {error&&<InlineStatus tone="danger">{error}</InlineStatus>}
  {lifetime?.status==="pending"&&<><InlineStatus tone="warning">Solicitação vitalícia: {lifetime.mode==="storefront"?"Loja virtual":"Catálogo"} — aguardando aprovação.</InlineStatus><label>Motivo da liberação<input value={reason} onChange={e=>setReason(e.target.value)} minLength={8} maxLength={240} placeholder="Ex.: pagamento único confirmado"/></label><ActionButton busy={approving} disabled={approving||reason.trim().length<8} onClick={()=>void approve()}>Liberar licença vitalícia</ActionButton></>}
  {state&&<><div className="commercial-summary">
    <div><span>Modalidade</span><strong>{state.mode==="catalog"?"Catálogo":state.mode==="storefront"?"Loja virtual":"A confirmar"}</strong></div>
    {state.source==="lifetime"?<><div><span>Licença</span><strong>Vitalícia</strong></div><div><span>Vencimento</span><strong>Sem vencimento</strong></div></>:state.allowed?<><div><span>Mensalidade consolidada</span><strong>{typeof state.monthlyTotalCents==="number"?money(state.monthlyTotalCents):"Sem dados"}</strong></div><div><span>Próximo vencimento</span><strong>{shortDate(state.nextDueOn)}</strong></div></>:null}
    <div><span>Produtos</span><strong>{state.productsUsed??"—"} / {state.limits?.products??"—"}</strong></div>
    <div><span>Fotos por produto</span><strong>{state.limits?.photos_per_product??"—"}</strong></div>
    <div><span>Serviços ativos</span><strong>{state.services?.length??0}</strong></div>
   </div><div className="commercial-action-bar"><StatusBadge tone={state.allowed?"success":"warning"}>{state.allowed?"Direitos vigentes":"Sem acesso vigente"}</StatusBadge></div></>}
  <div className="commercial-action-bar"><ActionButton variant="secondary" onClick={()=>void reload()} disabled={loading}><RefreshCw size={15}/> Atualizar contrato</ActionButton></div>
  <InlineStatus tone="info">Concessões, alterações e cancelamentos precisam ser validados pelo servidor. A liberação vitalícia é uma ação administrativa auditada e não gera cobrança recorrente.</InlineStatus>
 </Panel>;
}
export function CanonicalFinancePending(){
 return <Panel title="Financeiro consolidado" description="A nova Katáluu utiliza uma assinatura por loja com mensalidade e itens consolidados.">
  <InlineStatus tone="warning">A apresentação de mensalidades, reconciliação, recargas e estornos aguarda o contrato definitivo de consulta do Roberto. Para evitar dados incorretos, a visão financeira antiga não é apresentada neste módulo.</InlineStatus>
  <p>Os eventos financeiros continuam protegidos pela autoridade transacional. Nenhuma cobrança ou situação paga é presumida pelo navegador.</p>
 </Panel>;
}
