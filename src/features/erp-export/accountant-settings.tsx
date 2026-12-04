import { useActionNotification } from "../../ui/vitrina/action-feedback";
import {useCallback,useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {aiToken} from "../merchant-ai/client";
type State={available:boolean;settings:null|{recipient:string;include_people:boolean;enabled:boolean};reports:{period:string;sent_at:string|null;expires_at:string;attempts:number}[]};
export function AccountantSettings({db}:{db:SupabaseClient}){
 const toast=useActionNotification();
 const [state,setState]=useState<State|null>(null),[email,setEmail]=useState(""),[people,setPeople]=useState(false),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const call=useCallback(async(body?:object)=>{
  const response=await fetch("/api/billing/account?accountant=1",{method:body?"POST":"GET",headers:{Authorization:"Bearer "+await aiToken(db),"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
  const value=await response.json();if(!response.ok)throw Error(value.message||"Configuração indisponível.");
  return value as State;
 },[db]);
 useEffect(()=>{void call().then(v=>{setState(v);setEmail(v.settings?.recipient??"");setPeople(v.settings?.include_people??false);}).catch(()=>setMessage("Consulta indisponível."));},[call]);
 async function save(body:object){if(busy)return;setBusy(true);setMessage("");try{setState(await call(body));setConsent(false);setMessage("Configuração atualizada. Links anteriores revogados.");toast("success","Configuração atualizada. Links anteriores revogados.");}catch(e){const msg=e instanceof Error?e.message:"Operação indisponível. Tente novamente.";setMessage(msg);toast("error",msg);}finally{setBusy(false);}}
 return <section className="card"><h3>Relatório mensal para o contador</h3>
 <p>Envio mensal de resumo gerencial e links privados para os CSVs do mês anterior. Expiram em até sete dias.</p>
 {message&&<p role="status">{message}</p>}
 {!state?.available?<p>Envio automático ainda indisponível neste ambiente.</p>:<form onSubmit={e=>{e.preventDefault();void save({op:"save",email,includePeople:people,consent:true});}}>
 <label>E-mail do contador<input type="email" maxLength={254} required value={email} onChange={e=>{setEmail(e.target.value);setConsent(false);}}/></label>
 <label><input type="checkbox" checked={people} onChange={e=>{setPeople(e.target.checked);setConsent(false);}}/> Incluir identificação e contato dos compradores quando necessário.</label>
 <label><input type="checkbox" required checked={consent} onChange={e=>setConsent(e.target.checked)}/> Autorizo este destinatário a receber relatórios da loja; confirmo que tenho autorização para compartilhar os dados selecionados.</label>
 <button className="button" type="submit" disabled={busy||!consent}>Autorizar envio mensal</button>
 </form>}
 {state?.settings?.enabled&&<><p>Destinatário autorizado: {state.settings.recipient}</p><button className="kat-outline" type="button" disabled={busy} onClick={()=>void save({op:"revoke",confirm:true})}>Revogar autorização e links</button></>}
 {state?.reports.map(r=><p key={r.period}>{r.period.slice(0,7)} — {r.sent_at?"Enviado":r.attempts?"Em conciliação":"Pendente"}</p>)}
 </section>;
}
