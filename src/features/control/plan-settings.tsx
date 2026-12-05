import {useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {formatBillingMoney as money} from "../platform-subscription/plan-account";

type Offer={code:string;name:string;kind:string;mode:string;status:string;
 monthlyUnitCents:number|null;publishedVersion:string|null;products:number;
 photosPerProduct:number;salesEnabled:boolean;privateStoreId:string|null};
/** Miguel owns the final UI. This view reads the single SQL-priced Control
 * catalog; the obsolete tier matrix and trial campaign cannot reappear. */
export function PlanSettings({db}:{db:SupabaseClient}){
 const [offers,setOffers]=useState<Offer[]>([]);
 const [error,setError]=useState(""),[busy,setBusy]=useState(true);
 useEffect(()=>{
  let active=true;
  void db.auth.getSession().then(async ({data})=>{
   const token=data.session?.access_token;
   if(!token)throw Error("SESSION_REQUIRED");
   const response=await fetch("/api/control/commercial",{
    headers:{Authorization:"Bearer "+token},cache:"no-store"});
   if(!response.ok)throw Error("CONTROL_UNAVAILABLE");
   const value:unknown=await response.json();
   if(!value||typeof value!=="object"||!("offers" in value)||
    !Array.isArray(value.offers))throw Error("CONTROL_INVALID");
   if(active)setOffers(value.offers as Offer[]);
  }).catch(()=>{if(active)setError("Entre no Control com MFA para consultar os preços oficiais.");})
   .finally(()=>{if(active)setBusy(false);});
  return()=>{active=false;};
 },[db]);
 return <section className="kd-panel control-report-summary">
  <h2>Catálogo comercial</h2>
  <p>Planos, adicionais e condições privadas usam revisões de preço e limites publicadas no servidor.
   Não existe tabela local de preço ou carência configurável no navegador.</p>
  {busy?<p>Consultando catálogo oficial…</p>:error?<p role="alert">{error}</p>:
   <table><thead><tr><th>Oferta</th><th>Preço vigente</th><th>Situação</th></tr></thead>
    <tbody>{offers.map(o=><tr key={o.code}><td>{o.name}<small> {o.code}</small></td>
     <td>{typeof o.monthlyUnitCents==="number"?money(o.monthlyUnitCents)+"/mês":"Não configurado"}</td>
     <td>{o.salesEnabled&&o.status==="available"?"Disponível":"Bloqueado"}</td></tr>)}</tbody>
   </table>}
  <p>Publicação, cortesias e disponibilidade são administradas por operações auditadas
   de <code>/api/control/commercial</code>. Miguel integrará os formulários definitivos.</p>
 </section>;
}
