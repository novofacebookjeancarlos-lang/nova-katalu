import {useEffect,useState,type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {WorkspaceDrawer} from "../../ui/vitrina/workspace-drawer";
import {ActionButton,InlineStatus} from "../../ui/vitrina/primitives";
import {emptyMeasures,readShippingMeasures,ShippingMeasureFields,type ShippingMeasures} from "../../components/merchant/product-shipping-fields";
import "../../components/merchant/bulk-selection.css";

type Row={id:string;name:string;category_id:string|null};
type Category={id:string;name:string};
const UNCATEGORIZED="uncategorized";
export function shippingScope(rows:Row[],category:string){
 return rows.filter(p=>!category||(category===UNCATEGORIZED?p.category_id===null:p.category_id===category));
}
export function BulkShippingEditor({db,shop,close,onSaved}:{db:SupabaseClient;shop:string;close:()=>void;onSaved:(ids:string[],values:ShippingMeasures)=>void}){
 const [rows,setRows]=useState<Row[]>([]);
 const [categories,setCategories]=useState<Category[]>([]);
 const [category,setCategory]=useState("");
 const [selection,setSelection]=useState<string[]>([]);
 const [measures,setMeasures]=useState(emptyMeasures);
 const [loading,setLoading]=useState(true);
 const [loadFailed,setLoadFailed]=useState(false);
 const [retry,setRetry]=useState(0);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 useEffect(()=>{
  const controller=new AbortController();
  setLoading(true);setLoadFailed(false);setError("");setSelection([]);setCategory("");
  async function load(){
   try{
    const all:Row[]=[];const groups:Category[]=[];const size=200;
    for(let offset=0;;offset+=size){
     const {data,error}=await db.from("products").select("id,name,category_id").eq("store_id",shop).is("archived_at",null).order("name").order("id").range(offset,offset+size-1).abortSignal(controller.signal);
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
 const allSelected=scope.length>0&&scope.every(p=>selected.has(p.id));
 function chooseCategory(next:string){setCategory(next);setSelection(shippingScope(rows,next).map(p=>p.id));setError("");}
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy||loading||loadFailed||!selection.length)return;
  setError("");
  let values:ShippingMeasures;
  try{const parsed=readShippingMeasures(measures);if(!parsed)throw Error("Informe peso, altura, largura e comprimento.");values=parsed;}
  catch(e){setError(e instanceof Error?e.message:"Confira as medidas.");return;}
  const ids=scope.filter(p=>selected.has(p.id)).map(p=>p.id);
  if(!ids.length)return;
  setBusy(true);
  try{
   const {data,error}=await db.rpc("merchant_bulk_edit_products",{shop,product_ids:ids,operation:"shipping",amount:null,measures:values});
   if(error||data!==ids.length){
    const message=error?.message??"";
    setError(message.includes("BULK_SELECTION_CHANGED")?"A lista mudou. Recarregue e selecione novamente.":message.includes("BULK_DIMENSIONS_INVALID")?"Confira as quatro medidas.": "Não foi possível confirmar a atualização. Confira a seleção e tente novamente.");
    return;
   }
   onSaved(ids,values);
  }catch{setError("Não foi possível confirmar a atualização. Confira a lista antes de repetir.");}
  finally{setBusy(false);}
 }
 return <WorkspaceDrawer title="Aplicar peso e dimensões em massa" description="Medidas dos produtos já embalados, usadas no cálculo do frete." busy={busy} onClose={close}>
  <form onSubmit={save} aria-busy={busy||loading}>
   <div className="vt-entry-fields">
    {loading?<p role="status">Carregando todos os produtos…</p>:loadFailed?<InlineStatus tone="danger">Não foi possível carregar a lista completa. <button type="button" className="vt-secondary" onClick={()=>setRetry(n=>n+1)}>Tentar novamente</button></InlineStatus>:<>
     <label>Aplicar em<select value={category} disabled={busy} onChange={e=>chooseCategory(e.target.value)}><option value="">Todos os produtos</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}{rows.some(p=>p.category_id===null)&&<option value={UNCATEGORIZED}>Sem categoria</option>}</select></label>
     <section className="bulk-selection-review" aria-label="Produtos que receberão as medidas">
      <div className="bulk-selection-head"><strong>{selection.length} de {scope.length} selecionados</strong><button type="button" className="vt-secondary" disabled={busy||!scope.length} onClick={()=>setSelection(allSelected?[]:scope.map(p=>p.id))}>{allSelected?"Desmarcar todos":"Selecionar todos"}</button></div>
      <div className="bulk-selection-list">{scope.map(p=><label key={p.id}><input type="checkbox" checked={selected.has(p.id)} disabled={busy} onChange={e=>setSelection(old=>e.target.checked?[...new Set([...old,p.id])]:old.filter(id=>id!==p.id))}/><span>{p.name}<small>{categories.find(c=>c.id===p.category_id)?.name??"Sem categoria"}</small></span></label>)}{!scope.length&&<p>Nenhum produto nesta seleção.</p>}</div>
     </section>
     <p>As quatro medidas substituirão as anteriores somente nos produtos marcados. Preços, estoque e outros dados não serão alterados.</p>
     <ShippingMeasureFields values={measures} disabled={busy||!selection.length} change={(key,value)=>setMeasures(old=>({...old,[key]:value}))}/>
    </>}
    {error&&<InlineStatus tone="danger">{error}</InlineStatus>}
   </div>
   <footer><button type="button" className="vt-secondary" disabled={busy} onClick={close}>Cancelar</button><ActionButton type="submit" variant="primary" busy={busy} disabled={busy||loading||loadFailed||!selection.length}>{busy?"Aplicando…":"Aplicar em "+selection.length+" produto(s)"}</ActionButton></footer>
  </form>
 </WorkspaceDrawer>;
}
