import { ActionFeedback } from "../../ui/vitrina/action-feedback";
import {useCallback,useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Copy,Globe,RefreshCw,ShieldCheck} from "lucide-react";
type Txt={name:string;value:string};
type DomainState={available:boolean;allowed?:boolean;target?:string;message?:string;domain:null|{
 hostname:string;hostnameStatus:string;sslStatus:string;dnsReady:boolean;detached:boolean;checking:boolean;
 details:{dns?:{message:string;nameservers:string[]};ownership?:Txt|null;certificates?:Txt[];errors?:string[]};
}};
function DnsRecord({type,name,value}:{type:string;name:string;value:string}){
 const [copied,setCopied]=useState(false);
 return <div className="card"><dl><dt>Tipo</dt><dd>{type}</dd><dt>Nome</dt><dd>{name}</dd><dt>Destino ou valor</dt><dd style={{overflowWrap:"anywhere"}}>{value}</dd></dl>
 <button type="button" className="kat-outline" onClick={async()=>{try{await navigator.clipboard.writeText(value);setCopied(true);}catch{setCopied(false);}}}><Copy size={16}/>{copied?"Copiado":"Copiar valor"}</button></div>;
}
export function DomainSettings({db}:{db:SupabaseClient}){
 const [state,setState]=useState<DomainState|null>(null),[hostname,setHostname]=useState("");
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[failed,setFailed]=useState(false),[confirm,setConfirm]=useState(false);
 const request=useCallback(async(body?:object)=>{
  setBusy(true);setFailed(false);setMessage("");
  try{
   const {data}=await db.auth.getSession();if(!data.session)throw Error("Entre novamente na sua conta.");
   const response=await fetch("/api/billing/account?domain=1",{method:body?"POST":"GET",
     headers:{Authorization:"Bearer "+data.session.access_token,"Content-Type":"application/json"},
     ...(body?{body:JSON.stringify(body)}:{})});
   const result=await response.json() as DomainState;
   if(!response.ok)throw Error(result.message||"Não foi possível verificar o domínio.");
   setState(result);setMessage(result.message??"");setConfirm(false);
  }catch(e){setFailed(true);setMessage(e instanceof Error?e.message:"Não foi possível verificar o domínio.");}
  finally{setBusy(false);}
 },[db]);
 useEffect(()=>{void request();},[request]);
 const d=state?.domain,ready=!!d?.dnsReady&&d.hostnameStatus==="active"&&d.sslStatus==="active"&&!d.detached&&state?.allowed;
 return <section className="card">
 <h2><Globe size={20}/> Conectar domínio</h2>
 <ActionFeedback kind={failed?"error":"info"} message={message}/>
 {!state?<button type="button" className="kat-outline" disabled={busy} onClick={()=>void request()}>{busy?"Consultando…":"Consultar configuração"}</button>:!state.available?<p>A conexão de domínios ainda não está habilitada neste ambiente.</p>:<>
 {!state.allowed&&<p>Regularize o upgrade para ativar ou verificar seu domínio.</p>}
 {!d?<form onSubmit={e=>{e.preventDefault();void request({action:"reserve",hostname});}}>
 <label>Seu subdomínio<input required value={hostname} onChange={e=>setHostname(e.target.value)} placeholder="www.sualoja.com.br" maxLength={253}/></label>
 <p>Use www ou loja. Não informe http, barras, porta nem domínio raiz.</p>
 <button className="button" disabled={busy||!state.allowed||!hostname.trim()} type="submit">Conectar domínio</button>
 </form>:<>
 <h3>{d.hostname}</h3>
 <p role="status">{ready?"DNS e certificado confirmados":d.detached?"Domínio desconectado":d.checking?"Criação em conciliação":"Configuração pendente"}</p>
 <p>Crie o CNAME no provedor onde seu DNS está hospedado. Não compartilhe sua senha.</p>
 {state.target&&<DnsRecord type="CNAME" name={d.hostname.split(".")[0]} value={state.target}/>}
 {d.details.ownership&&<DnsRecord type="TXT" name={d.details.ownership.name} value={d.details.ownership.value}/>}
 {(d.details.certificates??[]).map((r,i)=><DnsRecord key={i} type="TXT" name={r.name} value={r.value}/>)}
 <p>DNS: {d.details.dns?.message??"Aguardando conferência."}</p>
 {!!d.details.dns?.nameservers.length&&<p>Servidores DNS encontrados: {d.details.dns.nameservers.join(", ")}</p>}
 <p><ShieldCheck size={16}/> Propriedade: {d.hostnameStatus==="active"?"Confirmada":"Pendente"} · SSL: {d.sslStatus==="active"?"Ativo":"Pendente"}</p>
 {(d.details.errors??[]).length>0&&<p>Cloudflare ainda não validou a configuração. Confira os registros acima e tente novamente.</p>}
 <button type="button" className="button" disabled={busy||!state.allowed} onClick={()=>void request({action:"verify"})}><RefreshCw size={16}/>{busy?"Verificando…":d.detached?"Reconectar e verificar":"Verificar DNS e SSL"}</button>
 {ready&&<p><a href={"https://"+d.hostname} target="_blank" rel="noopener noreferrer">Abrir domínio próprio</a></p>}
 {!d.detached&&<details><summary>Desconectar domínio</summary><p>O acesso volta ao endereço padrão. A assinatura não é cancelada nesta operação.</p><label><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> Confirmo a desconexão.</label><button type="button" className="kat-outline" disabled={busy||!confirm} onClick={()=>void request({action:"detach",confirm})}>Desconectar</button></details>}
 </>}
 <details><summary>Como configurar no Registro.br?</summary><p>Use o modo avançado para criar o CNAME de www. Se precisar redirecionar também a raiz, use um provedor DNS que suporte o redirecionamento HTTPS em conjunto com o CNAME. A raiz não deve receber um CNAME comum nem um IP copiado de outra loja.</p></details>
 </>}
 </section>;
}
