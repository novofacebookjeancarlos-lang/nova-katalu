import {useCallback,useEffect,useRef,useState,type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ArrowRight,ArrowUpRight,Copy,Globe,RefreshCw,Check,Link2Off} from "lucide-react";
import {UiIsland, Button as ActionButton, Field, Input, InlineNotice as InlineStatus, Card as Panel, Stack, Badge as StatusBadge, PageHeader, Skeleton} from "../../ui";
import {WorkspaceActions as ActionBar, WorkspaceActions as Cluster} from "../../ui/patterns/layout";
import {publicStoreDomain} from "../../lib/host-routing";
import {suggestCustomHostname} from "./domain-dns";



type Txt={name:string;value:string};
type DomainState={
 available:boolean;allowed?:boolean;target?:string;message?:string;storeUrl?:string;published?:boolean;
 domain:null|{hostname:string;hostnameStatus:string;sslStatus:string;dnsReady:boolean;detached:boolean;checking:boolean;
 details?:{dns?:{message:string};ownership?:Txt|null;certificates?:Txt[];errors?:string[]}};
};
function DnsField({label,value,fullName}:{label:string;value:string;fullName?:string}){
 const [feedback,setFeedback]=useState("");
 async function copy(){
  try{await navigator.clipboard.writeText(value);setFeedback(label+" copiado.");}
  catch{setFeedback("Selecione o texto para copiar manualmente.");}
 }
 return <div className="pt-dns-field"><dt>{label}</dt><dd>
  <span className="pt-dns-value"><code>{value}</code><ActionButton className="pt-dns-copy" type="button" variant="secondary" aria-label={"Copiar "+label.toLowerCase()+" "+value} onClick={()=>void copy()}><Copy size={15} aria-hidden="true"/></ActionButton></span>
  {fullName&&<small className="ui-muted">Nome completo: {fullName}</small>}
  {feedback&&<small role="status" className="ui-muted">{feedback}</small>}
 </dd></div>;
}
function DnsRecord({type,fullName,zone,value}:{type:"CNAME"|"TXT";fullName:string;zone:string;value:string}){
 const normalized=fullName.replace(/\.$/,"");
 const relative=normalized.toLowerCase().endsWith("."+zone.toLowerCase())?normalized.slice(0,-(zone.length+1)):normalized;
 return <dl className="ui-card pt-dns-record"><div className="pt-dns-field"><dt>Tipo</dt><dd className="ui-muted">{type}</dd></div>
  <DnsField key={relative} label="Nome" value={relative} fullName={relative===normalized?undefined:normalized}/>
  <DnsField key={value} label="Valor" value={value}/>
 </dl>;
}
function CurrentAddress({state}:{state:DomainState}){
 return state.storeUrl?<Panel title="Endereço atual" description="Seu endereço da Katáluu continua disponível, mesmo sem conectar um domínio próprio.">
  <Stack><code className="pt-entity-copy">{state.storeUrl}</code>
  {state.published?<ActionBar><a className="ui-button" data-variant="secondary" href={state.storeUrl} target="_blank" rel="noopener noreferrer">Abrir vitrine <ArrowUpRight size={15} aria-hidden="true"/></a></ActionBar>:<p>Publique sua vitrine para disponibilizar esse endereço aos clientes.</p>}</Stack>
 </Panel>:null;
}

export function DomainSettings({db}:{db:SupabaseClient}){
 const [state,setState]=useState<DomainState|null>(null),[hostname,setHostname]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
 const [confirm,setConfirm]=useState(false),[addressError,setAddressError]=useState("");
 const [prepared,setPrepared]=useState<string|null>(null);
 const inFlight=useRef(false);
 const [operation,setOperation]=useState<"reserve"|"verify"|"detach"|"read">("read");
 const request=useCallback(async(body?:{action:"reserve"|"verify"|"detach";hostname?:string;confirm?:boolean})=>{
  if(inFlight.current)return;inFlight.current=true;setOperation(body?.action??"read");
  setBusy(true);setError("");setMessage("");setAddressError("");
  try{
   const {data}=await db.auth.getSession();if(!data.session)throw Error("Entre novamente na sua conta.");
   const response=await fetch("/api/billing/account?domain=1",{method:body?"POST":"GET",headers:{Authorization:"Bearer "+data.session.access_token,"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{}),cache:"no-store"});
   const result=await response.json() as DomainState;
   if(!response.ok){
    const reason=result.message||"Não foi possível confirmar a conexão.";
    if(body?.action==="reserve"&&(response.status===400||response.status===409)){setAddressError(reason);return;}
    throw Error(reason);
   }
   if(typeof result.available!=="boolean"||!("domain" in result))throw Error("Não foi possível confirmar o estado do domínio.");
   setState(result);setConfirm(false);setMessage(result.message??"");
   if(body?.action==="reserve"&&result.domain){setPrepared(null);setMessage("Endereço registrado. Configure o CNAME abaixo.");}
   if(body?.action==="verify"&&result.domain)setMessage(result.domain.dnsReady&&result.domain.hostnameStatus==="active"&&result.domain.sslStatus==="active"?"DNS e HTTPS confirmados.":"Verificação concluída. Confira as etapas pendentes abaixo.");
   if(body?.action==="detach")setMessage("Domínio desconectado. Seu endereço da Katáluu foi preservado.");
  }catch(e){setError(e instanceof Error?e.message:"Não foi possível confirmar o domínio.");}
  finally{inFlight.current=false;setBusy(false);}
 },[db]);
 useEffect(()=>{void request();},[request]);
 let proposed:string|null=null;
 try{proposed=suggestCustomHostname(hostname,publicStoreDomain);}catch{/* show validation only on submit */}
 async function submit(event:FormEvent){
  event.preventDefault();if(busy||!state?.available)return;
  setAddressError("");setPrepared(null);
  let host:string;
  try{host=suggestCustomHostname(hostname,publicStoreDomain);}catch(e){setAddressError(e instanceof Error?e.message:"Informe um domínio válido.");return;}
  if(!state.allowed){setPrepared(host);return;}
  await request({action:"reserve",hostname:host});
 }
 const domain=state?.domain;
 const verified=!!(domain?.dnsReady&&domain.hostnameStatus==="active"&&domain.sslStatus==="active");
 const connected=verified&&!domain?.detached&&!!state?.allowed;
 const ready=connected&&state?.published!==false;
 const txt=new Map<string,Txt>();
 for(const record of [domain?.details?.ownership,...domain?.details?.certificates??[]])if(record)txt.set(JSON.stringify([record.name.replace(/\.$/,"").toLowerCase(),record.value]),record);
 const zone=domain?.hostname.split(".").slice(1).join(".")??"";
 return <UiIsland><Stack><PageHeader title="Domínio próprio" description="Conecte o endereço da sua loja e acompanhe DNS e HTTPS."/>
  <Panel title="Seu domínio na Katáluu" description="Use um endereço profissional que você já possui. O registro e a renovação são pagos ao seu registrador.">
   <Cluster><Globe size={20} aria-hidden="true"/><StatusBadge tone={ready?"success":state?.available&&state.allowed?"neutral":"warning"}>{ready?"Conectado":!state?"Consultando":!state.available?"Indisponível":!state.allowed?"Acesso indisponível":domain?.detached?"Desconectado":domain?"Configuração pendente":"Não conectado"}</StatusBadge></Cluster>
   {!state&&<>{busy?<Skeleton label="Consultando sua loja"/>:<p role="status">Não foi possível consultar a configuração.</p>}{!busy&&<ActionBar><ActionButton onClick={()=>void request()}>Tentar novamente</ActionButton></ActionBar>}</>}
   {error&&<InlineStatus tone="danger">{error}</InlineStatus>}
   {message&&<InlineStatus tone="info">{message}</InlineStatus>}
   {state&&!state.available&&<ActionBar><ActionButton variant="secondary" busy={busy&&operation==="read"} disabled={busy} feedback={{busyLabel:"Consultando…"}} onClick={()=>void request()}>Consultar novamente</ActionButton></ActionBar>}
  </Panel>
  {state?.available&&!domain&&<Panel title="1. Informe seu domínio" description="Digite o domínio que registrou. Vamos preparar o endereço e os registros necessários.">
   <Stack>
    {!state.allowed&&<InlineStatus tone="warning">Você pode consultar as instruções de DNS. Para liberar a conexão, fale com o parceiro responsável.</InlineStatus>}
    <form onSubmit={event=>void submit(event)} noValidate><Stack>
     <Field label="Domínio" hint="Exemplo: sualoja.com.br ou loja.sualoja.com.br" error={addressError||undefined}>
      <Input name="hostname" value={hostname} onChange={e=>{setHostname(e.target.value);setAddressError("");setPrepared(null);}} placeholder="sualoja.com.br" maxLength={253} autoCapitalize="none" spellCheck={false} disabled={busy} aria-invalid={!!addressError}/>
     </Field>
     {proposed&&<p>Endereço que será usado: <strong>{proposed}</strong>{proposed!==hostname.trim().toLowerCase().replace(/\.$/,"")?" (com www; o domínio sem www não é conectado automaticamente).":""}</p>}
     <ActionBar><ActionButton type="submit" busy={busy&&operation==="reserve"} disabled={busy} feedback={{busyLabel:"Registrando…"}}>{state.allowed?"Conectar domínio":"Ver instruções DNS"} <ArrowRight size={16} aria-hidden="true"/></ActionButton></ActionBar>
    </Stack></form>
   </Stack>
  </Panel>}
  {state?.available&&!domain&&prepared&&<Panel title="2. Registros DNS para preparar" description="Prévia das instruções. O domínio ainda não está conectado nem reservado.">
   <Stack><InlineStatus tone="warning">Não altere um endereço que já está em uso antes de liberar o domínio e concluir a conexão. O registro abaixo é apenas uma prévia.</InlineStatus>
    {state.target?<div className="pt-stack"><DnsRecord type="CNAME" fullName={prepared} zone={prepared.split(".").slice(1).join(".")} value={state.target}/></div>:<p>Destino DNS indisponível. Consulte novamente.</p>}
    <p>Quando a conexão for liberada, volte a esta página, conecte o endereço e siga as instruções de validação e HTTPS.</p>
    <ActionBar><ActionButton type="button" variant="secondary" busy={busy&&operation==="read"} disabled={busy} feedback={{busyLabel:"Consultando…"}} onClick={()=>void request()}>Atualizar situação do domínio <RefreshCw size={15} aria-hidden="true"/></ActionButton></ActionBar>
   </Stack>
  </Panel>}
  {state?.available&&domain&&<>
   <Panel title="1. Endereço informado" description="Domínio registrado para esta loja.">
    <Stack><strong>{domain.hostname}</strong>{!state.allowed&&<InlineStatus tone="warning">Fale com o parceiro responsável para liberar a conexão.</InlineStatus>}
     {ready&&<ActionBar><a className="ui-button" data-variant="primary" href={"https://"+domain.hostname} target="_blank" rel="noopener noreferrer">Abrir vitrine <ArrowUpRight size={16} aria-hidden="true"/></a></ActionBar>}
    </Stack>
   </Panel>
   <Panel title="2. Configure seu DNS" description="No painel do registrador do domínio, crie os registros abaixo. No Registro.br, abra o modo avançado da zona DNS.">
    <Stack>
     <p>{domain.dnsReady?"O CNAME foi confirmado. Adicione os registros TXT quando disponíveis.":"Crie o CNAME abaixo. Se já houver um registro no mesmo nome, confira o destino antes de substituir."}</p>
     <div className="pt-stack">{state.target&&<DnsRecord type="CNAME" fullName={domain.hostname} zone={zone} value={state.target}/>}
      {[...txt.values()].map(record=><DnsRecord key={JSON.stringify(record)} type="TXT" fullName={record.name} zone={zone} value={record.value}/>)}</div>
     {domain.dnsReady&&txt.size>0&&!verified&&<p>Se dois TXT tiverem o mesmo nome, registre cada valor separadamente.</p>}
     {!domain.dnsReady&&domain.details?.dns?.message&&<InlineStatus tone="warning">{domain.details.dns.message}</InlineStatus>}
    </Stack>
   </Panel>
   <Panel title="3. Verifique a conexão" description="Após salvar os registros DNS, confirme a propriedade e o certificado HTTPS.">
    <Stack>
     <Cluster>{[["DNS",domain.dnsReady],["Propriedade",domain.hostnameStatus==="active"],["HTTPS",domain.sslStatus==="active"]].map(([label,ok])=><StatusBadge key={String(label)} tone={ok?"success":"warning"}>{ok&&<Check size={13} aria-hidden="true"/>}{label}: {ok?"confirmado":"pendente"}</StatusBadge>)}</Cluster>
     {domain.checking&&<InlineStatus>Criação em conciliação. A verificação recuperará a solicitação existente sem duplicá-la.</InlineStatus>}
     {!ready&&!!domain.details?.errors?.length&&<InlineStatus tone="warning">A Cloudflare ainda não confirmou a validação. Confira os registros informados.</InlineStatus>}
     {connected&&state.published===false&&<InlineStatus tone="warning">DNS e HTTPS confirmados. Publique sua vitrine antes de abrir o domínio.</InlineStatus>}
     <ActionBar>{state.allowed?<ActionButton busy={busy&&operation==="verify"} disabled={busy} feedback={{busyLabel:"Verificando…",successLabel:"Verificado",confirmed:operation==="verify"&&verified&&!domain.detached&&!error,errorLabel:"Tentar novamente",failed:operation==="verify"&&!!error}} onClick={()=>void request({action:"verify"})}><RefreshCw size={16} aria-hidden="true"/>{domain.detached?"Reconectar e verificar":"Verificar DNS e HTTPS"}</ActionButton>:<ActionButton busy={busy&&operation==="read"} disabled={busy} feedback={{busyLabel:"Consultando…"}} onClick={()=>void request()}>Atualizar situação do domínio</ActionButton>}</ActionBar>
     {!domain.detached&&<>{confirm?<Stack><p>Desconectar este domínio? O endereço padrão da Katáluu será preservado.</p><ActionBar><ActionButton variant="danger" busy={busy&&operation==="detach"} disabled={busy} feedback={{busyLabel:"Desconectando…"}} onClick={()=>void request({action:"detach",confirm:true})}>Confirmar desconexão</ActionButton><ActionButton variant="secondary" disabled={busy} onClick={()=>setConfirm(false)}>Cancelar</ActionButton></ActionBar></Stack>:<ActionBar><ActionButton variant="secondary" disabled={busy} onClick={()=>setConfirm(true)}><Link2Off size={15} aria-hidden="true"/>Desconectar domínio</ActionButton></ActionBar>}</>}
    </Stack>
   </Panel>
  </>}
  {state&&<CurrentAddress state={state}/>}
 </Stack></UiIsland>;
}
