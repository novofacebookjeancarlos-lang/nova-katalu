import {ActionButton,useActionLock} from "../../ui/vitrina/primitives";
import { ActionFeedback } from "../../ui/vitrina/action-feedback";
import {useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {AccountRow} from "./accounts-contracts";
import {runAccountOperation} from "./accounts-client";

export function AdvancedAccountActions({db,account,onDone}:{db:SupabaseClient;account:AccountRow;onDone:(message:string)=>void}){
 const lock=useActionLock();
 const [owner,setOwner]=useState(false),[mode,setMode]=useState<"grant"|"revoke">(),[busy,setBusy]=useState(false),[reason,setReason]=useState(""),[message,setMessage]=useState("");
 useEffect(()=>{let current=true;void runAccountOperation(db,{op:"owner_status"}).then(data=>{if(current)setOwner(data.owner===true);}).catch(()=>{});return()=>{current=false;};},[db]);
 async function submit(){if(busy||!mode||!lock.acquire())return;setBusy(true);setMessage("");try{
  const result=await runAccountOperation(db,{op:mode==="grant"?"grant_admin":"revoke_admin",target:account.id,reason});
  onDone(result.message);
 }catch(e){setMessage(e instanceof Error?e.message:"Operação indisponível.");}finally{lock.release();setBusy(false);}}
 if(!owner||(account.store_id||!account.confirmed||account.blocked)&&!account.administrator)return null;
 return <section className="account-advanced">
  <div className="account-actions">
   <button type="button" className="control-secondary" disabled={busy} onClick={()=>{setMode(account.administrator?"revoke":"grant");setReason("");setMessage("");}}>{account.administrator?"Revogar acesso administrativo":"Conceder acesso administrativo"}</button>
  </div>
  {mode&&<form onSubmit={e=>{e.preventDefault();void submit();}}>
   <p>{mode==="grant"?"Concede acesso completo ao Control. Utilize apenas uma conta administrativa exclusiva.":"Remove o acesso ao Control e encerra as sessões."}</p>
   <label>Motivo<textarea required minLength={5} maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></label>
   <ActionButton type="submit" variant="danger" busy={busy} feedback={{busyLabel:"Executando…"}} disabled={reason.trim().length<5}>{"Confirmar "+(mode==="grant"?"permissão":"revogação")}</ActionButton>
   <button type="button" className="vt-secondary" disabled={busy} onClick={()=>{setMode(undefined);setMessage("");}}>Cancelar</button>
  </form>}
  <ActionFeedback kind="error" message={message}/>
 </section>;
}
