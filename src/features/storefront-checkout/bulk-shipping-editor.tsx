import {useEffect,useState,type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Package,Ruler,Search,ArrowUpRight} from "lucide-react";
import {ActionButton,InlineStatus,useActionLock} from "../../ui/vitrina/primitives";
import {emptyMeasures,readShippingMeasures,ShippingMeasureFields,type ShippingMeasures} from "../../components/merchant/product-shipping-fields";
import "../../components/merchant/bulk-selection.css";

type Row={id:string;name:string;category_id:string|null;photos:string[];visible:boolean};
type CurrentMeasures=Partial<Record<keyof ShippingMeasures,string>>;
type Category={id:string;name:string};
const UNCATEGORIZED="uncategorized";
export function shippingScope(rows:Row[],category:string){
 return rows.filter(p=>!category||(category===UNCATEGORIZED?p.category_id===null:p.category_id===category));
}
export function BulkShippingEditor({db,shop,onSaved,dimensions,dimensionsLoading,disabled,onEdit}:{db:SupabaseClient;shop:string;onSaved:(ids:string[],values:ShippingMeasures)=>void;dimensions:Record<string,CurrentMeasures>;dimensionsLoading:boolean;disabled:boolean;onEdit?:(id:string)=>void}){
 const [rows,setRows]=useState<Row[]>([]);
 const [categories,setCategories]=useState<Category[]>([]);
 const [category,setCategory]=useState("");
 const [query,setQuery]=useState("");
 const [success,setSuccess]=useState("");
 const [selection,setSelection]=useState<string[]>([]);
 const [measures,setMeasures]=useState(emptyMeasures);
 const [loading,setLoading]=useState(true);
 const [loadFailed,setLoadFailed]=useState(false);
 const [retry,setRetry]=useState(0);
 const [busy,setBusy]=useState(false);
 const lock=useActionLock();
 const [error,setError]=useState("");
 useEffect(()=>{
  const controller=new AbortController();
  setLoading(true);setLoadFailed(false);setError("");setSelection([]);setCategory("");
  async function load(){
   try{
    const all:Row[]=[];const groups:Category[]=[];const size=200;
    for(let offset=0;;offset+=size){
     const {data,error}=await db.from("products").select("id,name,category_id,photos,visible").eq("store_id",shop).is("archived_at",null).order("name").order("id").range(offset,offset+size-1).abortSignal(controller.signal);
     if(error)throw error;const page=(data??[]) as Row[];all.push(...page);if(page.length<size)break;
    }
    for(let offset=0;;offset+=size){
     const {data,error}=await db.from("categories").select("id,name").eq("store_id",shop).order("name").order("id").range(offset,offset+size-1).abortSignal(controller.signal);
     if(error)throw error;const page=(data??[]) as Category[];groups.push(...page);if(page.length<size)break;
    }
    if(controller.signal.aborted)return;
    if(new Set(all.map(p=>p.id)).size!==all.length)throw Error("Seleção alterada");
    setRows(all);setCategories(groups);setSelection(all.map(p=>p.id));
   }catch{if(!controller.signal.aborted)setLoadFailed(true);}
   finally{if(!controller.signal.aborted)setLoading(false);}
  }
  void load();return()=>controller.abort();
 },[db,shop,retry]);
 const scope=shippingScope(rows,category);
 const selected=new Set(selection);
 const shown=scope.filter(p=>p.name.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR")));
 const categoryNames=new Map(categories.map(c=>[c.id,c.name]));
 const locked=busy||disabled;
 const allSelected=scope.length>0&&scope.every(p=>selected.has(p.id));
 function chooseCategory(next:string){setCategory(next);setSelection(shippingScope(rows,next).map(p=>p.id));setError("");setSuccess("");setQuery("");}
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(locked||loading||loadFailed||!selection.length)return;
  setError("");setSuccess("");
  let values:ShippingMeasures;
  try{const parsed=readShippingMeasures(measures);if(!parsed)throw Error("Informe peso, altura, largura e comprimento.");values=parsed;}
  catch(e){setError(e instanceof Error?e.message:"Confira as medidas.");return;}
  const ids=scope.filter(p=>selected.has(p.id)).map(p=>p.id);
  if(!ids.length||!lock.acquire())return;
  setBusy(true);
  try{
   const {data,error}=await db.rpc("merchant_bulk_edit_products",{shop,product_ids:ids,operation:"shipping",amount:null,measures:values});
   if(error||data!==ids.length){
    const message=error?.message??"";
    setError(message.includes("BULK_SELECTION_CHANGED")?"A lista mudou. Recarregue e selecione novamente.":message.includes("BULK_DIMENSIONS_INVALID")?"Confira as quatro medidas.": "Não foi possível confirmar a atualização. Confira a seleção e tente novamente.");
    return;
   }
   onSaved(ids,values);
   setSuccess(ids.length+" produto(s) atualizado(s) com sucesso.");
  }catch{setError("Não foi possível confirmar a atualização. Confira a lista antes de repetir.");}
  finally{lock.release();setBusy(false);}
 }
 return <section className="shipping-surface shipping-inline-bulk" aria-label="Dimensões dos produtos">
  <div className="shipping-list-head"><div><h3><Ruler size={17}/> Peso e dimensões dos produtos</h3><p>Escolha todos os produtos ou uma categoria, desmarque exceções e aplique as medidas de uma vez.</p></div><span>{rows.length} produtos</span></div>
  <form onSubmit={save} aria-busy={busy||loading}>
   {loading?<p role="status">Carregando todos os produtos…</p>:loadFailed?<InlineStatus tone="danger">Não foi possível carregar a lista completa. <button type="button" className="vt-secondary" onClick={()=>setRetry(n=>n+1)}>Tentar novamente</button></InlineStatus>:<>
    <div className="shipping-bulk-filters">
     <label>Aplicar em<select value={category} disabled={locked} onChange={e=>chooseCategory(e.target.value)}><option value="">Todos os produtos</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}{rows.some(p=>p.category_id===null)&&<option value={UNCATEGORIZED}>Sem categoria</option>}</select></label>
     <label>Buscar produto<span className="shipping-search"><Search size={17}/><input type="search" value={query} disabled={locked} onChange={e=>setQuery(e.target.value)} placeholder="Buscar por nome"/></span></label>
    </div>
    <section className="bulk-selection-review" aria-label="Produtos que receberão as medidas">
     <div className="bulk-selection-head"><strong>{selection.length} de {scope.length} selecionados</strong><button type="button" className="vt-secondary" disabled={locked||!scope.length} onClick={()=>{setSelection(allSelected?[]:scope.map(p=>p.id));setSuccess("");}}>{allSelected?"Desmarcar todos":"Selecionar todos"}</button></div>
     {query.trim()&&<small>A busca apenas filtra a lista; a seleção dos demais produtos é mantida.</small>}
     <div className="bulk-selection-list shipping-inline-list">{shown.map(p=>{const m=dimensions[p.id];const complete=m?.width_cm&&m?.height_cm&&m?.length_cm&&m?.weight_kg;return <div className="shipping-inline-row" key={p.id}><label><input type="checkbox" checked={selected.has(p.id)} disabled={locked} onChange={e=>{setSelection(old=>e.target.checked?[...new Set([...old,p.id])]:old.filter(id=>id!==p.id));setSuccess("");}}/><span className="shipping-product-photo">{p.photos?.[0]?<img loading="lazy" src={p.photos[0]} alt=""/>:<Package size={20}/>}</span><span className="shipping-inline-name"><strong>{p.name}</strong><small>{categoryNames.get(p.category_id??"")??"Sem categoria"}{p.visible?"":" · Oculto"}</small><small>{dimensionsLoading?"Consultando medidas…":complete?m.width_cm+" × "+m.height_cm+" × "+m.length_cm+" cm · "+m.weight_kg+" kg":"Medidas não informadas"}</small></span></label>{p.visible&&onEdit&&<button type="button" className="vt-secondary shipping-single-edit" aria-label={"Editar medidas de "+p.name} disabled={locked} onClick={()=>onEdit(p.id)}><ArrowUpRight size={17}/></button>}</div>})}{!shown.length&&<p>Nenhum produto encontrado.</p>}</div>
    </section>
    <div className="shipping-bulk-measures"><h3>Medidas para aplicar</h3><p>Informe as medidas do produto embalado. Somente os itens marcados serão alterados.</p><ShippingMeasureFields values={measures} disabled={locked||!selection.length} change={(key,value)=>{setMeasures(old=>({...old,[key]:value}));setSuccess("");}}/></div>
   </>}
   {error&&<InlineStatus tone="danger">{error}</InlineStatus>}
   {success&&<p className="shipping-feedback" role="status">{success}</p>}
   <footer><ActionButton type="submit" variant="primary" busy={busy} disabled={locked||loading||loadFailed||!selection.length} feedback={{busyLabel:"Aplicando…",successLabel:"Aplicado",confirmed:!!success,errorLabel:"Tentar novamente",failed:!!error}}>{"Aplicar em "+selection.length+" produto(s)"}</ActionButton></footer>
  </form>
 </section>;
}
