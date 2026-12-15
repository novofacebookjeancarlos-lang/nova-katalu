import {useCallback,useEffect,useState,type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ActionButton,DataTable,InlineStatus,Panel,StatusBadge,useActionLock} from "../../ui/vitrina/primitives";
import {money,parseControlCommercialCatalog,controlOfferStatus,type ControlCommercialOffer} from "../commercial-ui/contracts";
import {parseEnteredMonthlyPrice} from "./offer-input";
import {RefreshCw,Plus,BookOpen,PauseCircle,CheckCircle2} from "lucide-react";
import "../commercial-ui/commercial-ui.css";

type ControlResult={offers:unknown;state:unknown};
type DraftKind="expansion"|"addon"|"consumption";
type SalesMode="any"|"catalog"|"storefront";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function CommercialControl({db}:{db:SupabaseClient}){
 const [offers,setOffers]=useState<ControlCommercialOffer[]>([]),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const [showForm,setShowForm]=useState(false),[publishing,setPublishing]=useState<ControlCommercialOffer|null>(null);
 const [code,setCode]=useState(""),[name,setName]=useState(""),[kind,setKind]=useState<DraftKind>("addon"),[mode,setMode]=useState<SalesMode>("any");
 const [products,setProducts]=useState(""),[photos,setPhotos]=useState(""),[maxQuantity,setMaxQuantity]=useState(""),[privateStore,setPrivateStore]=useState("");
 const [service,setService]=useState(""),[dependencies,setDependencies]=useState("");
 const [price,setPrice]=useState(""),[version,setVersion]=useState("");
 const authorized=useCallback(async(init?:RequestInit)=>{
  const {data,error}=await db.auth.getSession();if(error||!data.session)throw Error("CONTROL_SESSION");
  const headers=new Headers(init?.headers);headers.set("Authorization","Bearer "+data.session.access_token);
  if(init?.body)headers.set("Content-Type","application/json");
  const response=await fetch("/api/control/commercial",{...init,headers,cache:"no-store"});
  if(!response.ok)throw Error("CONTROL_COMMERCIAL_UNAVAILABLE");
  return response.json() as Promise<ControlResult & {code?:string;offerId?:string;ok?:boolean}>;
 },[db]);
 const load=useCallback(async()=>{setError("");setLoading(true);try{
  const payload=await authorized();setOffers(parseControlCommercialCatalog(payload));
 }catch{setError("O catálogo do Control está indisponível ou sua sessão administrativa não está autorizada. Recarregue e tente novamente.");}
 finally{setLoading(false);}},[authorized]);
 useEffect(()=>{void load();},[load]);
 const lock=useActionLock();
 const [operation,setOperation]=useState<{action:unknown;code:unknown}>();
 async function execute(body:Record<string,unknown>,success:string,verify:(response:ControlResult & {code?:string;offerId?:string;ok?:boolean})=>boolean){
  if(busy||!lock.acquire())return false;
  setOperation({action:body.action,code:body.code});setBusy(true);setError("");setNotice("");
  try{
   const response=await authorized({method:"POST",body:JSON.stringify(body)});
   if(!verify(response))throw Error("CONTROL_MUTATION_UNCONFIRMED");
   setNotice(success);await load();return true;
  }catch{setError("Não foi possível confirmar a alteração. Nenhuma oferta ou preço deve ser considerado atualizado. Confira o catálogo e tente novamente.");return false;}
  finally{lock.release();setBusy(false);}
 }
 async function define(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const quantity=Number(maxQuantity),p=products.trim()===""?0:Number(products),f=photos.trim()===""?0:Number(photos);
  const depends=dependencies.split(",").map(value=>value.trim()).filter(Boolean);
  if(!Number.isSafeInteger(quantity)||quantity<1||quantity>1000||!Number.isSafeInteger(p)||p<0||!Number.isSafeInteger(f)||f<0||
      (privateStore&&!uuid.test(privateStore))||depends.some(value=>!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/.test(value))||
      (kind==="addon"&&(!/^[a-z][a-z0-9_]*$/.test(service)||p!==0||f!==0))||
      (kind==="expansion"&&(mode!=="any"||((p>0?1:0)+(f>0?1:0)!==1)))||
      (kind==="consumption"&&(p>0||f>0))){
   setError("Confira o tipo, os limites, o serviço, as dependências e a loja. Adicionais exigem serviço e nenhum aumento de estoque; capacidades exigem apenas produtos OU fotos.");return;
  }
  const success=await execute({action:"define",code:code.trim(),name:name.trim(),kind,mode,products:p,photos:f,maxQuantity:quantity,
    dependencies:depends,status:"draft",privateStoreId:privateStore||null,service:service||null},
   "Definição salva como rascunho. Nenhum preço ou cobrança foi criado.",result=>result.code===code.trim());
  if(success){setShowForm(false);setCode("");setName("");setProducts("");setPhotos("");setMaxQuantity("");setPrivateStore("");setService("");setDependencies("");}
 }
 async function makeAvailable(offer:ControlCommercialOffer){
  const next=offer.kind==="consumption"&&offer.status==="available"?"paused":"available";
  const result=await execute({action:"define",code:offer.code,name:offer.name,kind:offer.kind,mode:offer.mode,
    products:offer.products,photos:offer.photosPerProduct,service:offer.service,
    dependencies:offer.dependencies,maxQuantity:offer.maxQuantity,privateStoreId:offer.privateStoreId,status:next},
   offer.kind==="consumption"?"Disponibilidade de consumo atualizada, sem mensalidade.":"Recurso preparado. Ele só poderá ser contratado depois de publicar uma versão de preço e habilitar a venda.",r=>r.code===offer.code);
  if(result&&offer.kind!=="consumption")setPublishing(offer);
 }
 async function publish(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!publishing)return;
  const cents=parseEnteredMonthlyPrice(price);
  if(cents===null||!version.trim()){setError("Informe uma mensalidade positiva (ex.: 19,90) e uma versão identificável antes de publicar.");return;}
  const success=await execute({action:"publish",code:publishing.code,version:version.trim(),monthlyCents:cents,salesEnabled:false,featureEnabled:true},
   "Revisão do preço registrada no servidor com vendas inicialmente pausadas. Habilite a venda depois de conferir os dados.",r=>typeof r.offerId==="string"&&uuid.test(r.offerId));
  if(success){setPublishing(null);setPrice("");setVersion("");}
 }
 async function toggleSales(offer:ControlCommercialOffer){
  const next=!offer.salesEnabled;
  if(!window.confirm(next?"Habilitar a venda desta oferta e seu preço publicado?":"Pausar novas contratações desta oferta? Os contratos existentes permanecem sob a autoridade comercial."))return;
  await execute({action:"availability",code:offer.code,salesEnabled:next,featureEnabled:true},
   next?"Contratação habilitada pelo Control.":"Novas contratações pausadas pelo Control.",r=>r.ok===true);
 }
 return <div className="commercial-account">
  <header className="commercial-account-head"><h2>Catálogo comercial</h2><p>Defina recursos, publique versões imutáveis de preço e controle novas vendas. Os direitos e pagamentos permanecem com os servidores de Adão e Roberto.</p></header>
  <div className="commercial-action-bar"><ActionButton variant="secondary" busy={loading} disabled={busy} feedback={{busyLabel:"Recarregando…"}} onClick={()=>void load()}><RefreshCw size={15}/> Recarregar</ActionButton><ActionButton variant="secondary" disabled={busy} onClick={()=>setShowForm(v=>!v)}><Plus size={15}/> Nova definição</ActionButton></div>
  {loading&&<p className="vt-loading-block" role="status">Consultando ofertas e revisões…</p>}
  {error&&<InlineStatus tone="danger">{error}</InlineStatus>}
  {notice&&<InlineStatus tone="success">{notice}</InlineStatus>}
  {showForm&&<Panel title="Nova definição de recurso" description="Crie somente o rascunho. Preços e disponibilidade exigem etapas independentes de confirmação.">
   <form className="form-grid" onSubmit={event=>void define(event)}>
    <label>Código único<input required pattern="[a-z][a-z0-9_]*(\\.[a-z][a-z0-9_]*)*" value={code} onChange={e=>setCode(e.target.value)} placeholder="addon.meu_recurso"/></label>
    <label>Nome público<input required minLength={2} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label>Tipo de recurso<select value={kind} onChange={e=>setKind(e.target.value as DraftKind)}><option value="addon">Adicional</option><option value="expansion">Capacidade</option><option value="consumption">Consumo avulso</option></select></label>
    <label>Disponível para<select value={mode} onChange={e=>setMode(e.target.value as SalesMode)}><option value="any">Catálogo e loja</option><option value="catalog">Catálogo</option><option value="storefront">Loja virtual</option></select></label>
    <label>Produtos adicionais<input type="number" min="0" step="1" value={products} placeholder="0" onChange={e=>setProducts(e.target.value)}/></label>
    <label>Fotos adicionais<input type="number" min="0" step="1" value={photos} placeholder="0" onChange={e=>setPhotos(e.target.value)}/></label>
    <label>Quantidade máxima<input type="number" min="1" max="1000" step="1" required value={maxQuantity} onChange={e=>setMaxQuantity(e.target.value)}/></label>
    {kind==="addon"&&<label>Identificador técnico do serviço<input required pattern="[a-z][a-z0-9_]*" value={service} onChange={e=>setService(e.target.value)} placeholder="google_shopping"/></label>}
    <label>Dependências (códigos separados por vírgula)<input value={dependencies} onChange={e=>setDependencies(e.target.value)} placeholder="plan.storefront.base"/></label>
    <label>Loja exclusiva (opcional)<input value={privateStore} onChange={e=>setPrivateStore(e.target.value.trim())} placeholder="Identificador da loja"/></label>
    <div className="commercial-action-bar"><ActionButton type="submit" busy={busy&&operation?.action==="define"} disabled={busy} feedback={{busyLabel:"Salvando…"}}>Salvar rascunho</ActionButton><ActionButton type="button" variant="secondary" disabled={busy} onClick={()=>setShowForm(false)}>Cancelar</ActionButton></div>
   </form></Panel>}
  {publishing&&<Panel title={"Publicar preço de " + publishing.name} description="O valor digitado é cadastrado como versão de preço no servidor. Não há cálculo de pró-rata nem cobrança nesta tela.">
   <form onSubmit={event=>void publish(event)} className="form-grid">
    <label>Nova versão<input value={version} maxLength={80} required onChange={e=>setVersion(e.target.value)} placeholder="Ex.: 2026-12-v2"/></label>
    <label>Valor mensal (R$)<input type="text" inputMode="decimal" required pattern="[0-9]+(,[0-9]{2})?" value={price} onChange={e=>setPrice(e.target.value)} placeholder="19,90"/></label>
    <InlineStatus tone="warning">A versão será registrada inicialmente com novas vendas pausadas. Confira a oferta publicada antes de habilitar.</InlineStatus>
    <div className="commercial-action-bar"><ActionButton type="submit" busy={busy&&operation?.action==="publish"} disabled={busy} feedback={{busyLabel:"Publicando…"}}>Publicar versão com vendas pausadas</ActionButton><ActionButton type="button" variant="secondary" disabled={busy} onClick={()=>setPublishing(null)}>Cancelar</ActionButton></div>
   </form></Panel>}
  <Panel title="Ofertas e versões" description="Vendas novas só são possíveis após habilitação explícita. Rascunhos e preços ausentes não são oferecidos publicamente.">
   <DataTable label="Ofertas comerciais do Control" mobileList><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Recurso</th><th role="columnheader" scope="col">Tipo</th><th role="columnheader" scope="col">Modalidade</th><th role="columnheader" scope="col">Versão</th><th role="columnheader" scope="col">Mensalidade</th><th role="columnheader" scope="col">Situação</th><th role="columnheader" scope="col" data-table-actions>Ações</th></tr></thead>
    <tbody role="rowgroup">{offers.map(o=><tr role="row" key={o.code}><th role="rowheader" scope="row"><strong>{o.name}</strong><small style={{display:"block"}}>{o.code}</small></th><td role="cell"><span data-vt-cell-label aria-hidden="true">Tipo</span>{o.kind}</td><td role="cell"><span data-vt-cell-label aria-hidden="true">Modalidade</span>{o.mode}</td><td role="cell"><span data-vt-cell-label aria-hidden="true">Versão</span>{o.publishedVersion??"—"}</td><td role="cell"><span data-vt-cell-label aria-hidden="true">Mensalidade</span>{o.kind==="consumption"?"Consumo":o.monthlyUnitCents!==null?money(o.monthlyUnitCents):"Não definido"}</td><td role="cell"><span data-vt-cell-label aria-hidden="true">Situação</span><StatusBadge tone={controlOfferStatus(o).tone}>{controlOfferStatus(o).label}</StatusBadge></td>
     <td role="cell" data-table-actions><div className="commercial-action-bar" data-table-action-group>{o.status==="draft"||o.status==="paused"||(o.kind==="consumption"&&o.status==="available")?<ActionButton type="button" variant="secondary" busy={busy&&operation?.action==="define"&&operation?.code===o.code} disabled={busy} feedback={{busyLabel:"Atualizando…"}} onClick={()=>void makeAvailable(o)}>{o.kind==="consumption"?(o.status==="available"?"Pausar consumo":"Habilitar consumo"):"Preparar recurso"}</ActionButton>:null}
     {o.status==="available"&&o.kind!=="consumption"?<ActionButton type="button" variant="secondary" disabled={busy} onClick={()=>{setPublishing(o);setPrice("");setVersion("");}}>Publicar versão</ActionButton>:null}
     {o.status==="available"&&o.publishedOfferId?<ActionButton type="button" variant="secondary" busy={busy&&operation?.action==="availability"&&operation?.code===o.code} disabled={busy} feedback={{busyLabel:"Atualizando…"}} onClick={()=>void toggleSales(o)}>{o.salesEnabled?<><PauseCircle size={15}/> Pausar vendas</>:<><CheckCircle2 size={15}/> Habilitar vendas</>}</ActionButton>:null}</div></td></tr>)}</tbody>
   </DataTable>
   {!loading&&!offers.length&&<InlineStatus tone="warning"><BookOpen size={17}/> Nenhuma definição comercial cadastrada até agora.</InlineStatus>}
  </Panel>
  <InlineStatus tone="info">Vendas, valores contratados, concessões, cancelamentos, mensalidades e conciliação são controlados no servidor. O painel não presume pagamento nem recalcula parcelas.</InlineStatus>
 </div>;
}
