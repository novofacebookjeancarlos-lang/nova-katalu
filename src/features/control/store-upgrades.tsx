import { ActionFeedback } from "../../ui/vitrina/action-feedback";
import {useCallback,useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {formatBillingDate,formatBillingMoney} from "../platform-subscription/plan-account";
type Item={kind:string;name:string;featureEnabled:boolean;saleEnabled:boolean;monthlyCents:number|null;contractCents:number|null;status:string|null;paidUntil:string|null;renewalDue:string|null;pilotExpiresAt:string|null;allowed:boolean};
export function StoreUpgrades({db,shop}:{db:SupabaseClient;shop:string}){
 const [items,setItems]=useState<Item[]|null>(null);
 const [selected,setSelected]=useState("");
 const [days,setDays]=useState("7");
 const [reason,setReason]=useState("");
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 const [failed,setFailed]=useState(false);
 const reload=useCallback(async()=>{
  const {data,error}=await db.rpc("control_upgrade_overview",{shop});
  if(error){setFailed(true);setMessage("Não foi possível consultar os upgrades.");return;}
  setItems(data as Item[]);setFailed(false);
 },[db,shop]);
 useEffect(()=>{void reload();},[reload]);
 async function save(){
  if(busy||!selected||reason.trim().length<3)return;
  setBusy(true);setMessage("");setFailed(false);
  try{
   const {error}=await db.rpc("control_upgrade_pilot",{shop,requested_kind:selected,days:Number(days),reason:reason.trim()});
   if(error)throw error;
   setReason("");setMessage("Alteração registrada na auditoria.");await reload();
  }catch{setFailed(true);setMessage("Não foi possível alterar o piloto. Confira a elegibilidade do plano e a flag do recurso.");}
  finally{setBusy(false);}
 }
 return <section className="kd-panel control-report-summary">
 <h3>Upgrades da loja</h3>
 <ActionFeedback kind={failed?"error":"success"} message={message}/>
 {!items?<button className="control-secondary" onClick={()=>void reload()}>Consultar novamente</button>:<>
 <dl className="control-detail-list">{items.map(item=><div key={item.kind}><dt>{item.name}</dt><dd>{item.allowed?"Acesso liberado":item.status??"Não contratado"} · {formatBillingMoney(item.contractCents??item.monthlyCents)}{item.renewalDue&&" · Vence "+formatBillingDate(item.renewalDue)}{item.pilotExpiresAt&&" · Piloto até "+new Date(item.pilotExpiresAt).toLocaleDateString("pt-BR")}{!item.featureEnabled&&" · Flag desligada"}</dd></div>)}</dl>
 <form onSubmit={e=>{e.preventDefault();void save();}}>
 <div className="form-grid"><label>Upgrade<select required value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Selecionar</option>{items.map(i=><option value={i.kind} key={i.kind}>{i.name}</option>)}</select></label>
 <label>Operação<select value={days} onChange={e=>setDays(e.target.value)}><option value="7">Piloto por 7 dias</option><option value="30">Piloto por 30 dias</option><option value="0">Revogar piloto</option></select></label></div>
 <label>Motivo<input required minLength={3} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
 <button className="control-secondary" disabled={busy||!selected||reason.trim().length<3} type="submit">{busy?"Salvando…":"Salvar piloto"}</button>
 </form><p>O piloto não cria cobrança nem ativa o plano base. A flag global precisa estar habilitada.</p></>}
 </section>;
}
