import {useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {formatBillingMoney as money} from "../platform-subscription/plan-account";
type Snapshot={allowed:boolean;reason:string;source:string;mode?:string;
 monthlyTotalCents?:number;nextDueOn?:string|null;
 limits?:{products:number;photos_per_product:number};productsUsed?:number;
 services?:string[]};
/** Retired personalized quote/courtesy actions cannot be submitted from Control.
 * Miguel's final operations form consumes /api/control/commercial. */
export function SubscriptionOperations({db,shop,mode:_mode}:{
 db:SupabaseClient;shop:string;mode:string;
}){
 const [state,setState]=useState<Snapshot|null>(null);
 const [busy,setBusy]=useState(true),[error,setError]=useState("");
 useEffect(()=>{
  let live=true;
  void db.auth.getSession().then(async ({data})=>{
   const token=data.session?.access_token;
   if(!token)throw Error("ADMIN_SESSION_REQUIRED");
   const res=await fetch("/api/control/commercial?store="+encodeURIComponent(shop),{
    headers:{Authorization:"Bearer "+token},cache:"no-store"});
   if(!res.ok)throw Error("CONTROL_UNAVAILABLE");
   const json:unknown=await res.json();
   if(!json||typeof json!=="object"||!("state" in json))throw Error("CONTROL_INVALID");
   if(live)setState(json.state as Snapshot);
  }).catch(()=>{if(live)setError("Não foi possível consultar os direitos oficiais desta loja.");})
   .finally(()=>{if(live)setBusy(false);});
  return()=>{live=false;};
 },[db,shop]);
 return <section className="kd-panel control-report-summary">
  <h3>Contrato e direitos oficiais</h3>
  {busy?<p>Consultando estado comercial…</p>:error?<p role="alert">{error}</p>:
   state?<dl className="control-detail-list">
    <div><dt>Autorização</dt><dd>{state.allowed?"Permitida":"Bloqueada"} · {state.reason}</dd></div>
    <div><dt>Fonte</dt><dd>{state.source}</dd></div>
    <div><dt>Modalidade</dt><dd>{state.mode??"Sem plano vigente"}</dd></div>
    <div><dt>Mensalidade única</dt><dd>{typeof state.monthlyTotalCents==="number"?money(state.monthlyTotalCents):"Não contratada"}</dd></div>
    <div><dt>Produtos</dt><dd>{state.productsUsed??0}/{state.limits?.products??0}</dd></div>
    <div><dt>Fotos por produto</dt><dd>{state.limits?.photos_per_product??0}</dd></div>
    <div><dt>Adicionais ativos</dt><dd>{state.services?.join(", ")||"Nenhum"}</dd></div>
    <div><dt>Próximo vencimento</dt><dd>{state.nextDueOn??"Aguardando confirmação financeira"}</dd></div>
   </dl>:<p>Nenhum contrato comercial vigente.</p>}
  <p>Alterações de preço, cortesia e expansão usam cotação e comandos auditados
   do Control. Não há mais upgrade calculado pelo navegador.</p>
 </section>;
}
