import {useActionLock} from "../../ui/vitrina/primitives";
import {UiIsland,Card,Button as ActionButton,Input,Select,InlineNotice,Choice} from "../../ui";
import {useCallback,useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Copy,RefreshCw,ExternalLink} from "lucide-react";
import {aiToken} from "../merchant-ai/client";
import { googleVerificationToken } from "./site-verification";
import type {VariantMeta} from "./feed-format";

type Product={id:string;name:string;variants:{id:string;label:string;google_feed_variant_meta:VariantMeta|null|VariantMeta[]}[]};
type Config={enabled:boolean;verified_host:string|null;revision:number;published_revision:number|null;last_generated_at:string|null;status:string;url:string;tsvUrl:string;diagnostics:{count?:number;invalid?:number;remaining?:number;message?:string;issues?:{variantId:string;product:string;reason:string}[]}};
type State={available:boolean;host:string;mode:string;verificationToken:string|null;config:Config|null;products:Product[];page:number};
const states:Record<string,string>={pending:"Aguardando geração",ready:"Arquivo gerado",blocked:"Acesso ou checkout indisponível",verify_host:"Confirme o domínio no Merchant Center",checking_images:"Validando imagens",invalid:"Dados inválidos",disabled:"Desativado"};
function VariantEditor({variant,save,busy}:{variant:Product["variants"][number];save:(body:object)=>Promise<boolean>;busy:boolean}){
 const m=Array.isArray(variant.google_feed_variant_meta)?variant.google_feed_variant_meta[0]:variant.google_feed_variant_meta;
 const [brand,setBrand]=useState(m?.brand??""),[gtin,setGtin]=useState(m?.gtin??""),[mpn,setMpn]=useState(m?.mpn??"");
 const [exists,setExists]=useState(m?.identifier_exists??true),[condition,setCondition]=useState(m?.condition??"new");
 const [category,setCategory]=useState(m?.google_category??""),[gender,setGender]=useState(m?.gender??""),[age,setAge]=useState(m?.age_group??"");
 return <details className="pt-feature-disclosure"><summary>{variant.label} · {m?"Identificadores registrados":"Pendente"}</summary>
 <form className="pt-stack" onSubmit={e=>{e.preventDefault();void save({op:"metadata",variant:variant.id,brand:exists?brand:"",gtin:exists?gtin:"",mpn:exists?mpn:"",identifierExists:exists,condition,googleCategory:category,gender,ageGroup:age});}}>
  <Choice checked={!exists} onChange={e=>setExists(!e.target.checked)} label="Produto não possui marca, GTIN ou MPN atribuídos pelo fabricante."/>
  <div className="pt-form-grid"><label className="pt-form-label">Marca<Input disabled={!exists} value={brand} maxLength={70} onChange={e=>setBrand(e.target.value)}/></label>
  <label className="pt-form-label">GTIN / EAN<Input disabled={!exists} value={gtin} inputMode="numeric" maxLength={14} onChange={e=>setGtin(e.target.value)}/></label>
  <label className="pt-form-label">MPN (código do fabricante)<Input disabled={!exists} value={mpn} maxLength={70} onChange={e=>setMpn(e.target.value)}/></label>
  <label className="pt-form-label">Condição<Select value={condition} onChange={e=>setCondition(e.target.value as VariantMeta["condition"])}><option value="new">Novo</option><option value="used">Usado</option><option value="refurbished">Recondicionado</option></Select></label>
  <label className="pt-form-label">Categoria Google (ID)<Input value={category} onChange={e=>setCategory(e.target.value)} maxLength={200}/></label>
  <label className="pt-form-label">Gênero<Select value={gender} onChange={e=>setGender(e.target.value)}><option value="">Não se aplica</option><option value="male">Masculino</option><option value="female">Feminino</option><option value="unisex">Unissex</option></Select></label>
  <label className="pt-form-label">Faixa etária<Select value={age} onChange={e=>setAge(e.target.value)}><option value="">Não se aplica</option><option value="newborn">Recém-nascido</option><option value="infant">Bebê</option><option value="toddler">Primeira infância</option><option value="kids">Infantil</option><option value="adult">Adulto</option></Select></label></div>
  <ActionButton type="submit" variant="secondary" busy={busy} feedback={{busyLabel:"Salvando…"}}>Salvar dados da variação</ActionButton>
 </form></details>;
}
export function GoogleFeedWorkspace({db}:{db:SupabaseClient}){
 const [state,setState]=useState<State|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[failed,setFailed]=useState(false),[confirmed,setConfirmed]=useState(false),[change,setChange]=useState<"rotate"|"disable"|null>(null);
 const lock=useActionLock();
 const [operation,setOperation]=useState("");
 const [verificationDraft,setVerificationDraft]=useState<string|null>(null);
 const [verificationError,setVerificationError]=useState("");
 const call=useCallback(async(body?:object,page=0)=>{
  const res=await fetch("/api/billing/account?google_feed=1&page="+page,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+await aiToken(db),"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
  const result=await res.json();if(!res.ok)throw Error(result.message||"Não foi possível consultar o feed.");return result as State;
 },[db]);
 const load=useCallback(async(page=0)=>{setBusy(true);setFailed(false);try{setState(await call(undefined,page));}catch(e){setFailed(true);setMessage(e instanceof Error?e.message:"Consulta indisponível.");}finally{setBusy(false);}},[call]);
 useEffect(()=>{void load();},[load]);
 async function action(body:object){if(busy||!lock.acquire())return false;setOperation("op" in body?String(body.op):"");setBusy(true);setFailed(false);setMessage("");
  try{setState(await call(body,state?.page??0));setMessage("Configuração atualizada.");setConfirmed(false);setChange(null);return true;}
  catch(e){setFailed(true);setMessage(e instanceof Error?e.message:"Operação indisponível.");return false;}finally{lock.release();setBusy(false);}
 }
 async function copy(value:string){try{await navigator.clipboard.writeText(value);setMessage("URL copiada.");setFailed(false);}catch{setMessage("Selecione a URL e copie manualmente.");setFailed(true);}}
 async function saveVerification(value:string){
  setVerificationError("");
  if(value.trim()&&!googleVerificationToken(value)){
   setVerificationError("Cole a tag HTML de verificação do Google ou somente o código do campo content.");
   return;
  }
  if(await action({op:"verification",value})){
   setVerificationDraft(null);
   setMessage(value.trim()?"Tag salva. Volte ao Merchant Center e clique em Verificar.":"Tag de verificação removida.");
  }
 }
 const c=state?.config;
 return <UiIsland><Card title="Fonte de produtos do Google" description="Gere um arquivo de produtos por variação para importar no Merchant Center. Não cria anúncios nem garante aprovação.">
 {message&&<InlineNotice tone={failed?"danger":"success"}>{message}</InlineNotice>}
 {!state?<ActionButton variant="secondary" disabled={busy} onClick={()=>void load()}>Consultar configuração</ActionButton>:<>
  {!state.available&&<p>Upgrade ainda não habilitado para esta loja.</p>}
  {state.mode!=="storefront"&&<p>Este piloto exige loja virtual com checkout online. O catálogo exclusivamente por WhatsApp não está habilitado.</p>}
  <div className="pt-feature-panel"><h3>Endereço da loja</h3><p>https://{state.host}</p><p>Confirme e reivindique este endereço no Merchant Center. A Katálu registra sua confirmação, mas não verifica a conta Google automaticamente.</p>
   <a className="ui-button" href="https://merchants.google.com/" target="_blank" rel="noopener noreferrer">Abrir Merchant Center <ExternalLink size={14}/></a>
   {state.available&&state.mode==="storefront"&&<form className="pt-stack" onSubmit={event=>{event.preventDefault();void saveVerification(verificationDraft??state.verificationToken??"");}}>
    <label className="pt-form-label">Tag HTML de verificação do Google
     <Input value={verificationDraft??state.verificationToken??""} maxLength={512}
      placeholder='<meta name="google-site-verification" content="…">'
      onChange={event=>{setVerificationDraft(event.target.value);setVerificationError("");}}
      aria-invalid={!!verificationError} aria-describedby={verificationError?"google-verification-help google-verification-error":"google-verification-help"}/>
    </label>
    <p id="google-verification-help">No Merchant Center, selecione Adicionar uma tag HTML. Cole a tag aqui, salve e volte ao Google para verificar a loja.</p>
    {verificationError&&<p id="google-verification-error" role="alert">{verificationError}</p>}
    <div className="pt-workspace-actions">
     <ActionButton type="submit" busy={busy&&operation==="verification"} disabled={busy||!(verificationDraft??state.verificationToken??"").trim()} feedback={{busyLabel:"Salvando…",successLabel:"Salvo",confirmed:operation==="verification"&&verificationDraft===null&&!!state.verificationToken&&!failed,errorLabel:"Tentar novamente",failed:operation==="verification"&&failed}}>Salvar tag de verificação</ActionButton>
     {state.verificationToken&&<ActionButton variant="secondary" type="button" disabled={busy} onClick={()=>void saveVerification("")}>Remover tag</ActionButton>}
    </div>
   </form>}
   {state.available&&state.mode==="storefront"&&(!c?.enabled||c.verified_host!==state.host)&&<>
    <Choice checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} label="Confirmei a propriedade do endereço no Merchant Center."/>
    <ActionButton type="button" busy={busy&&operation==="enable"} disabled={busy||!confirmed} feedback={{busyLabel:"Habilitando…"}} onClick={()=>void action({op:"enable",host:state.host,confirmed:true})}>Habilitar fonte de produtos</ActionButton></>}
  </div>
  {c&&<section className="pt-feature-panel"><h3>Situação do arquivo</h3><p role="status">{states[c.status]??c.status}{c.revision!==c.published_revision?" · Há alterações para publicar":""}</p>
   {c.last_generated_at&&<p>Última geração: {new Date(c.last_generated_at).toLocaleString("pt-BR")}</p>}
   {c.diagnostics.count!==undefined&&<p>{c.diagnostics.count} variações exportadas · {c.diagnostics.invalid??0} pendências</p>}
   {c.diagnostics.remaining!==undefined&&<p>{c.diagnostics.remaining} imagens aguardando verificação.</p>}
   {c.diagnostics.message&&<p>{c.diagnostics.message}</p>}
   {c.enabled&&<><label className="pt-form-label">URL XML<Input readOnly value={c.url}/></label><ActionButton variant="secondary" type="button" onClick={()=>void copy(c.url)}><Copy size={16}/> Copiar XML</ActionButton>
    <label className="pt-form-label">URL TSV<Input readOnly value={c.tsvUrl}/></label><ActionButton variant="secondary" type="button" onClick={()=>void copy(c.tsvUrl)}><Copy size={16}/> Copiar TSV</ActionButton>
    <p>Use a URL XML em fontes de dados por arquivo, com atualização diária, idioma português e país Brasil. Configure frete e devoluções no Google. A URL funciona como chave de acesso ao catálogo público; não divulgue sem necessidade.</p>
    <div className="pt-workspace-actions"><ActionButton type="button" busy={busy&&operation==="refresh"} disabled={busy||!state.available} feedback={{busyLabel:"Atualizando…",errorLabel:"Tentar novamente",failed:operation==="refresh"&&failed}} onClick={()=>void action({op:"refresh"})}><RefreshCw size={16}/> Atualizar arquivo</ActionButton><ActionButton variant="secondary" type="button" disabled={busy} onClick={()=>setChange("rotate")}>Trocar URL</ActionButton><ActionButton variant="secondary" type="button" disabled={busy} onClick={()=>setChange("disable")}>Desativar feed</ActionButton></div>
   </>}
   {change&&<div><p>{change==="rotate"?"A URL anterior será revogada. Atualize a fonte no Google.":"O arquivo deixará de ser disponibilizado. A remoção no Google depende do processamento do Merchant Center."}</p><ActionButton type="button" variant="secondary" disabled={busy} onClick={()=>void action({op:change,confirmed:true})}>Confirmar</ActionButton><ActionButton type="button" variant="secondary" onClick={()=>setChange(null)}>Voltar</ActionButton></div>}
   {!!c.diagnostics.issues?.length&&<details><summary>Erros por produto e variação (até 100)</summary>{c.diagnostics.issues.map(i=><p key={i.variantId}>{i.product} — {i.reason}</p>)}</details>}
  </section>}
  {state.available&&state.mode==="storefront"&&<section className="pt-feature-panel"><h3>Dados do Google por variação</h3><p>Preencha os identificadores reais. Use fotos originais com no mínimo 500 × 500 pixels e descrições que correspondam ao produto.</p>
   {!state.products.length&&<p>Nenhum produto publicado nesta página.</p>}
   {state.products.map(p=><details className="pt-feature-disclosure" key={p.id}><summary>{p.name} · {p.variants.length} variações</summary>{p.variants.map(v=><VariantEditor key={v.id} variant={v} save={action} busy={busy}/>)}</details>)}
   <div className="pt-workspace-actions"><ActionButton variant="secondary" type="button" disabled={busy||state.page===0} onClick={()=>void load(state.page-1)}>Anterior</ActionButton><span>Página {state.page+1}</span><ActionButton variant="secondary" type="button" disabled={busy||state.products.length<20} onClick={()=>void load(state.page+1)}>Próxima</ActionButton></div>
  </section>}
 </>}
 </Card></UiIsland>;
}
