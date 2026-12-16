import {useCallback,useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {aiToken} from "../merchant-ai/client";
import {UiIsland,Card,Field,Input,Choice,Button} from "../../ui";
type State={available:boolean;settings:null|{recipient:string;include_people:boolean;enabled:boolean};reports:{period:string;sent_at:string|null;expires_at:string;attempts:number}[]};
export function AccountantSettings({db}:{db:SupabaseClient}){
 const [state,setState]=useState<State|null>(null),[email,setEmail]=useState(""),[people,setPeople]=useState(false),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const call=useCallback(async(body?:object)=>{
  const response=await fetch("/api/billing/account?accountant=1",{method:body?"POST":"GET",headers:{Authorization:"Bearer "+await aiToken(db),"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
  const value=await response.json();if(!response.ok)throw Error(value.message||"Configuração indisponível.");
  return value as State;
 },[db]);
 useEffect(()=>{void call().then(v=>{setState(v);setEmail(v.settings?.recipient??"");setPeople(v.settings?.include_people??false);}).catch(()=>setMessage("Consulta indisponível."));},[call]);
 async function save(body:object){if(busy)return;setBusy(true);setMessage("");try{setState(await call(body));setConsent(false);setMessage("Configuração atualizada. Links anteriores revogados.");}catch(e){setMessage(e instanceof Error?e.message:"Operação indisponível.");}finally{setBusy(false);}}
 return <UiIsland><Card title="Relatório mensal para o contador" description="Envio mensal de resumo gerencial e links privados para os CSVs do mês anterior. Expiram em até sete dias.">
 {message&&<p role="status">{message}</p>}
 {!state?.available?<p>Envio automático ainda indisponível neste ambiente.</p>:<form className="pt-stack" onSubmit={e=>{e.preventDefault();void save({op:"save",email,includePeople:people,consent:true});}}>
 <Field label="E-mail do contador"><Input type="email" maxLength={254} required value={email} onChange={e=>{setEmail(e.target.value);setConsent(false);}}/></Field>
 <Choice checked={people} onChange={e=>{setPeople(e.target.checked);setConsent(false);}} label="Incluir identificação e contato dos compradores quando necessário."/>
 <Choice required checked={consent} onChange={e=>setConsent(e.target.checked)} label="Autorizo este destinatário a receber relatórios da loja; confirmo que tenho autorização para compartilhar os dados selecionados."/>
 <Button variant="primary" type="submit" disabled={busy||!consent}>Autorizar envio mensal</Button>
 </form>}
 {state?.settings?.enabled&&<><p>Destinatário autorizado: {state.settings.recipient}</p><Button variant="secondary" type="button" disabled={busy} onClick={()=>void save({op:"revoke",confirm:true})}>Revogar autorização e links</Button></>}
 {state?.reports.map(r=><p key={r.period}>{r.period.slice(0,7)} — {r.sent_at?"Enviado":r.attempts?"Em conciliação":"Pendente"}</p>)}
 </Card></UiIsland>;
}
