import {useCallback,useEffect,useState,type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ActionButton,DataTable,InlineStatus,Panel,StatusBadge} from "../../ui/vitrina/primitives";
import {money,isCommercialOffer,type CommercialOffer} from "../commercial-ui/contracts";
import {RefreshCw,Plus,BookOpen} from "lucide-react";
import "../commercial-ui/commercial-ui.css";

type ControlResult={offers:unknown;state:unknown};
export function CommercialControl({db}:{db:SupabaseClient}){
 const [offers,setOffers]=useState<CommercialOffer[]>([]),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const [showForm,setShowForm]=useState(false);
 const [code,setCode]=useState(""),[name,setName]=useState(""),[kind,setKind]=useState<"expansion"|"addon"|"consumption">("addon"),[mode,setMode]=useState<"any"|"catalog"|"storefront">("any");
 const [products,setProducts]=useState(""),[photos,setPhotos]=useState(""),[maxQuantity,setMaxQuantity]=useState("1");
 const authorized=useCallback(async(init?:RequestInit)=>{
  const {data,error}=await db.auth.getSession();if(error||!data.session)throw Error("CONTROL_SESSION");
  const headers=new Headers(init?.headers);headers.set("Authorization","Bearer "+data.session.access_token);
  if(init?.body)headers.set("Content-Type","application/json");
  const response=await fetch("/api/control/commercial",{...init,headers,cache:"no-store"});
  if(!response.ok)throw Error("CONTROL_COMMERCIAL_UNAVAILABLE");
  return response.json() as Promise<ControlResult>;
 },[db]);
 const load=useCallback(async()=>{setError("");setLoading(true);try{
  const payload=await authorized();
  if(!Array.isArray(payload.offers)||!payload.offers.every(isCommercialOffer))throw Error("CONTROL_CONTRACT_INVALID");
  setOffers(payload.offers);
 }catch{setError("O catálogo comercial do Control está indisponível ou sua sessão administrativa não está autorizada. Atualize e tente novamente.");}
 finally{setLoading(false);}},[authorized]);
 useEffect(()=>{void load();},[load]);
 async function define(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy)return;setBusy(true);setError("");setNotice("");
  const quantity=Number(maxQuantity),p=products.trim()===""?0:Number(products),f=photos.trim()===""?0:Number(photos);
  if(!Number.isSafeInteger(quantity)||quantity<1||!Number.isSafeInteger(p)||p<0||!Number.isSafeInteger(f)||f<0){setError("Confira as quantidades e limites. Use números inteiros não negativos.");setBusy(false);return;}
  try{
   await authorized({method:"POST",body:JSON.stringify({action:"define",code:code.trim(),name:name.trim(),kind,mode,products:p,photos:f,maxQuantity:quantity,dependencies:[],status:"draft",privateStoreId:null,service:null})});
   setNotice("Definição criada como rascunho. A publicação exige versão e preço autorizados pelo responsável.");
   setShowForm(false);setCode("");setName("");await load();
  }catch{setError("Não foi possível salvar a definição no servidor. Nenhum preço ou oferta foi publicado.");}
  finally{setBusy(false);}
 }
 return <div className="commercial-account">
  <header className="commercial-account-head"><h1>Catálogo comercial do Control</h1><p>Ofertas versionadas. Este painel apenas apresenta dados e solicita alterações à autoridade do Adão.</p></header>
  <div className="commercial-action-bar"><ActionButton variant="secondary" disabled={busy} onClick={()=>void load()}><RefreshCw size={15}/> Recarregar catálogo</ActionButton><ActionButton variant="secondary" onClick={()=>setShowForm(v=>!v)}><Plus size={15}/> Definir oferta</ActionButton></div>
  {loading&&<p className="vt-loading-block" role="status">Verificando ofertas publicadas…</p>}
  {error&&<InlineStatus tone="danger">{error}</InlineStatus>}
  {notice&&<InlineStatus tone="success">{notice}</InlineStatus>}
  {showForm&&<Panel title="Nova definição de recurso" description="Esta ação só cria um rascunho, sem preço, concessão ou cobrança.">
   <form className="form-grid" onSubmit={event=>void define(event)}>
    <label>Código único<input required pattern="[a-z][a-z0-9_]*(\\.[a-z][a-z0-9_]*)*" value={code} onChange={e=>setCode(e.target.value)} placeholder="addon.meu_recurso"/></label>
    <label>Nome público<input required minLength={2} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label>Tipo de recurso<select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option value="addon">Adicional</option><option value="expansion">Capacidade</option><option value="consumption">Consumo avulso</option></select></label>
    <label>Disponível para<select value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="any">Catálogo e loja</option><option value="catalog">Catálogo</option><option value="storefront">Loja virtual</option></select></label>
    <label>Produtos adicionais<input type="number" min="0" step="1" value={products} placeholder="0" onChange={e=>setProducts(e.target.value)}/></label>
    <label>Fotos adicionais<input type="number" min="0" step="1" value={photos} placeholder="0" onChange={e=>setPhotos(e.target.value)}/></label>
    <label>Quantidade máxima<input type="number" min="1" step="1" required value={maxQuantity} onChange={e=>setMaxQuantity(e.target.value)}/></label>
    <div className="commercial-action-bar"><ActionButton type="submit" busy={busy}>Salvar rascunho</ActionButton><ActionButton type="button" variant="secondary" disabled={busy} onClick={()=>setShowForm(false)}>Cancelar</ActionButton></div>
   </form></Panel>}
  <Panel title="Ofertas e versões" description="O preço só existe quando o Control publica uma revisão. Esta tela não cria cobrança ou vigência.">
   <DataTable label="Ofertas comerciais do Control"><thead><tr><th>Recurso</th><th>Tipo</th><th>Modalidade</th><th>Versão</th><th>Mensalidade</th><th>Disponibilidade</th></tr></thead>
    <tbody>{offers.map(o=><tr key={o.code}><th scope="row"><strong>{o.name}</strong><small style={{display:"block"}}>{o.code}</small></th><td>{o.kind}</td><td>{o.mode}</td><td>{o.version??"—"}</td><td>{o.monthlyUnitCents!==null?money(o.monthlyUnitCents):"Não definido"}</td><td><StatusBadge tone={o.state==="available"?"success":"warning"}>{o.state==="available"?"Disponível":"Não publicado"}</StatusBadge></td></tr>)}</tbody>
   </DataTable>
   {!loading&&!offers.length&&<InlineStatus tone="warning"><BookOpen size={17}/> Nenhuma oferta foi publicada até agora.</InlineStatus>}
  </Panel>
  <InlineStatus tone="info">Publicação e revisão de preços, cobranças, grants e conciliação seguem os contratos de Adão e Roberto. Nenhuma alteração financeira é calculada ou gravada pelo navegador.</InlineStatus>
 </div>;
}
