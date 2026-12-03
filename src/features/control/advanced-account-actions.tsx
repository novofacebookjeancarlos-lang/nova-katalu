import {Shield,Trash2,ChevronRight} from "lucide-react";
import {useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {AccountRow} from "./accounts-contracts";
import type {DeletePreview} from "./operations-contracts";
import {runAccountOperation} from "./accounts-client";
export function AdvancedAccountActions({db,account,onDone}:{db:SupabaseClient;account:AccountRow;onDone:(message:string)=>void}){
 const [owner,setOwner]=useState(false),[preview,setPreview]=useState<DeletePreview>(),[checking,setChecking]=useState(false),[mode,setMode]=useState<"delete"|"grant"|"revoke">(),[busy,setBusy]=useState(false),[reason,setReason]=useState(""),[email,setEmail]=useState(""),[message,setMessage]=useState("");
 useEffect(()=>{let current=true;void runAccountOperation(db,{op:"owner_status"}).then(data=>{if(current)setOwner(data.owner===true);}).catch(()=>{});return()=>{current=false;};},[db]);
 async function inspect(){setChecking(true);setPreview(undefined);setMessage("");try{const {data,error}=await db.rpc("control_delete_preview",{target:account.id});if(error||!data)throw Error("Não foi possível consultar os vínculos.");setPreview(data);setMode("delete");}catch(e){setMessage(e instanceof Error?e.message:"Consulta indisponível.");}finally{setChecking(false);}}
 async function submit(){if(busy||!mode)return;setBusy(true);setMessage("");try{const result=mode==="delete"&&preview?.store_id?await runAccountOperation(db,{op:"delete_with_store",target:account.id,shop:preview.store_id,email,reason}):mode==="grant"||mode==="revoke"?await runAccountOperation(db,{op:mode==="grant"?"grant_admin":"revoke_admin",target:account.id,reason}):null;if(result)onDone(result.message);}catch(e){setMessage(e instanceof Error?e.message:"Operação indisponível.");}finally{setBusy(false);}}
 const canDelete=!!account.store_id&&!account.administrator,canManage=owner&&(account.administrator||(!account.store_id&&account.confirmed&&!account.blocked));
 if(!canDelete&&!canManage)return null;
 return <section className="account-advanced ctrl-account-group"><h3>{canDelete?"Exclusão da loja e conta":"Permissões administrativas"}</h3>
  <div className="ctrl-action-list">
   {!account.administrator&&account.store_id&&<button type="button" aria-label="Verificar exclusão da loja e conta" className="ctrl-account-action" data-danger="true" disabled={checking||busy} onClick={()=>void inspect()}><span className="ctrl-action-icon"><Trash2 size={17} aria-hidden="true"/></span><span className="ctrl-action-copy"><strong>{checking?"Consultando…":"Verificar exclusão da loja e conta"}</strong><small>Consultar vínculos antes de remover dados</small></span><ChevronRight className="ctrl-action-arrow" size={16} aria-hidden="true"/></button>}
   {owner&&(account.administrator||(!account.store_id&&account.confirmed&&!account.blocked))&&<button type="button" aria-label={account.administrator?"Revogar acesso administrativo":"Conceder acesso administrativo"} className="ctrl-account-action" disabled={busy} onClick={()=>{setMode(account.administrator?"revoke":"grant");setReason("");setMessage("");}}><span className="ctrl-action-icon"><Shield size={17} aria-hidden="true"/></span><span className="ctrl-action-copy"><strong>{account.administrator?"Revogar acesso administrativo":"Conceder acesso administrativo"}</strong><small>Gerenciar permissões no Control</small></span><ChevronRight className="ctrl-action-arrow" size={16} aria-hidden="true"/></button>}
  </div>
  {mode==="delete"&&preview&&<div className="ctrl-action-review" data-danger="true"><div><strong>{preview.allowed?"Loja vazia elegível para exclusão":"Exclusão protegida"}</strong><p>{preview.allowed?"Não foram localizados vínculos impeditivos. Esta ação é irreversível.":"Os vínculos abaixo precisam ser encerrados ou tratados antes de remover a loja."}</p>{!preview.allowed&&<ul>{preview.blockers.map((b,i)=><li key={b.relation+i}>{b.relation.replace(/^public\./,"")} · {b.count} registro(s)</li>)}</ul>}</div></div>}
  {mode&&(mode!=="delete"||preview?.allowed)&&<form onSubmit={e=>{e.preventDefault();void submit();}}>
   {mode==="delete"?<label>Digite o e-mail da conta<input type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>:<p>{mode==="grant"?"Concede acesso completo ao Control. Utilize apenas uma conta administrativa exclusiva.":"Remove o acesso ao Control e encerra as sessões."}</p>}
   <label>Motivo<textarea required minLength={5} maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></label>
   <footer><button type="button" className="vt-secondary" disabled={busy} onClick={()=>{setMode(undefined);setMessage("");}}>Cancelar</button><button type="submit" className={mode==="grant"?undefined:"vt-danger"} disabled={busy||reason.trim().length<5||(mode==="delete"&&email!==account.email)}>{busy?"Executando…":"Confirmar "+(mode==="delete"?"exclusão":mode==="grant"?"permissão":"revogação")}</button>
   </footer>
  </form>}
  {message&&<p role="alert">{message}</p>}
 </section>;
}
