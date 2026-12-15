import {ActionButton,useActionLock} from "../../ui/vitrina/primitives";
import { numberOrBlank,numberFromDraft } from "../../lib/numeric-input";
import { ProductThumbnailLabel } from "../../ui/vitrina/product-thumbnail";
import { productPhoto } from "../../lib/product-photo";
import { useEffect,useState,type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { money } from "../../lib/brand";
import type { Product } from "../../lib/catalog";
import { userErrorMessage } from "../../lib/user-errors";
import "../../ui/vitrina/merchant-operations.css";
type Supplier={id:string;name:string;document:string;email:string;phone:string;notes:string;active:boolean};
type Line={variant_id:string;quantity:number;unit_cost_cents:number;name?:string;label?:string};
type Purchase={id:string;supplier_id:string;supplier_name:string;reference:string;ordered_on:string;due_on:string;lines:Line[];total_cents:number;status:"draft"|"received"|"cancelled"};
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date());
const emptyLine=():Line=>({variant_id:"",quantity:NaN,unit_cost_cents:NaN});
export function Purchases({db,shop,products,refresh}:{db:SupabaseClient;shop:string;products:Product[];refresh:()=>Promise<void>}){
  const [suppliers,setSuppliers]=useState<Supplier[]>([]);
  const [purchases,setPurchases]=useState<Purchase[]>([]);
  const [tab,setTab]=useState<"compras"|"fornecedores">("compras");
  const [supplier,setSupplier]=useState<Partial<Supplier>>();
  const [draft,setDraft]=useState<Purchase>();
  const [busy,setBusy]=useState(false);
  const lock=useActionLock();
  const [operation,setOperation]=useState("");
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const variants=products.flatMap(p=>p.variants.map(v=>({id:v.id,label:p.name+" · "+v.label,thumbnail:productPhoto(p,v)})));
  async function load(){
    const [a,b]=await Promise.all([db.from("merchant_suppliers").select("*").eq("store_id",shop).order("name"),db.from("merchant_purchases").select("*").eq("store_id",shop).order("created_at",{ascending:false}).limit(100)]);
    if(a.error||b.error) throw a.error??b.error;
    setSuppliers(a.data??[]);setPurchases(b.data??[]);
  }
  useEffect(()=>{setLoading(true);void load().catch(()=>setError("Não foi possível carregar compras e fornecedores.")).finally(()=>setLoading(false));},[db,shop]);
  async function run(action:()=>Promise<void>,success:string,key:string){
    if(busy||!lock.acquire())return;setOperation(key);setBusy(true);setError("");setNotice("");
    try{await action();await load();setNotice(success);}catch(e){setError(userErrorMessage(e,"Não foi possível concluir. Confira os dados e tente novamente."));}finally{lock.release();setBusy(false);}
  }
  function saveSupplier(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!supplier)return;
    void run(async()=>{
      const payload={store_id:shop,name:supplier.name?.trim(),document:supplier.document??"",email:supplier.email??"",phone:supplier.phone??"",notes:supplier.notes??"",active:supplier.active??true};
      const result=supplier.id?await db.from("merchant_suppliers").update(payload).eq("store_id",shop).eq("id",supplier.id):await db.from("merchant_suppliers").insert(payload);
      if(result.error)throw result.error;setSupplier(undefined);
    },"Fornecedor salvo.","supplier");
  }
  function savePurchase(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!draft)return;
    if(draft.lines.some(line=>!Number.isSafeInteger(line.quantity)||line.quantity<1||!Number.isSafeInteger(line.unit_cost_cents)||line.unit_cost_cents<0)){setError("Informe a quantidade e o custo de cada item.");return;}
    void run(async()=>{
      const {error}=await db.rpc("save_merchant_purchase",{shop,purchase:draft.id,supplier:draft.supplier_id,invoice:draft.reference,ordered:draft.ordered_on,due:draft.due_on,entries:draft.lines.map(({variant_id,quantity,unit_cost_cents})=>({variant_id,quantity,unit_cost_cents}))});
      if(error)throw error;setDraft(undefined);
    },"Compra salva como rascunho.","draft");
  }
  function finish(row:Purchase,action:"receive"|"cancel"){
    if(!window.confirm(action==="receive"?"Confirmar recebimento? O estoque e a despesa serão registrados.":"Cancelar este rascunho?"))return;
    void run(async()=>{const {error}=await db.rpc("finish_merchant_purchase",{shop,purchase:row.id,action});if(error)throw error;await refresh();},action==="receive"?"Recebimento registrado.":"Compra cancelada.",row.id+":"+action);
  }
  const total=draft?.lines.reduce((sum,l)=>sum+(Number.isFinite(l.quantity*l.unit_cost_cents)?l.quantity*l.unit_cost_cents:0),0)??0;
  const received=purchases.filter(p=>p.status==="received");
  return <section className="vt-catalog merchant-operations" aria-label="Compras e fornecedores">
    <div className="vt-surface ops-head"><div><h2>Compras e fornecedores</h2><p>Organize entradas de mercadoria e acompanhe seus compromissos.</p></div><div className="vt-actions"><button type="button" className="vt-secondary" onClick={()=>{setTab("compras");setSupplier(undefined)}}>Compras</button><button type="button" className="vt-secondary" onClick={()=>{setTab("fornecedores");setDraft(undefined)}}>Fornecedores</button></div></div>
    {error&&<p role="alert" className="vt-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {loading?<p role="status">Carregando…</p>:tab==="fornecedores"?<>
      <div className="vt-surface ops-head"><h3>Fornecedores · {suppliers.length}</h3><button type="button" disabled={busy} onClick={()=>setSupplier({active:true})}>Novo fornecedor</button></div>
      {supplier&&<form className="vt-surface ops-form" onSubmit={saveSupplier}><h3>{supplier.id?"Editar fornecedor":"Novo fornecedor"}</h3><div className="form-grid">
        {([["name","Nome"],["document","CPF/CNPJ"],["email","E-mail"],["phone","Telefone"],["notes","Observações"]] as const).map(([key,label])=><label key={key}>{label}<input required={key==="name"} type={key==="email"?"email":"text"} maxLength={key==="notes"?1000:key==="email"?254:key==="document"?30:key==="phone"?40:150} value={supplier[key]??""} onChange={e=>setSupplier({...supplier,[key]:e.target.value})}/></label>)}
        <label><input type="checkbox" checked={supplier.active??true} onChange={e=>setSupplier({...supplier,active:e.target.checked})}/> Ativo</label></div><div className="vt-actions"><button type="button" className="vt-secondary" disabled={busy} onClick={()=>setSupplier(undefined)}>Cancelar</button><ActionButton type="submit" busy={busy&&operation==="supplier"} disabled={busy} feedback={{busyLabel:"Salvando…",errorLabel:"Tentar novamente",failed:operation==="supplier"&&!!error}}>Salvar fornecedor</ActionButton></div></form>}
      <div className="vt-surface ops-table">{suppliers.length?suppliers.map(s=><div className="ops-row" key={s.id}><div><strong>{s.name}</strong><p>{s.active?"Ativo":"Inativo"} · {s.phone||s.email||"Sem contato"}</p></div><button className="vt-secondary" type="button" disabled={busy} onClick={()=>setSupplier(s)}>Editar</button></div>):<p>Nenhum fornecedor cadastrado.</p>}</div>
    </>:<>
      <div className="ops-kpis"><div className="vt-surface"><small>Compras recebidas (últimas 100)</small><h3>{received.length}</h3></div><div className="vt-surface"><small>Total recebido (últimas 100)</small><h3>{money(received.reduce((sum,p)=>sum+Number(p.total_cents),0))}</h3></div></div>
      <div className="vt-surface ops-head"><h3>Histórico de compras</h3><button disabled={busy||!suppliers.some(s=>s.active)||!variants.length} onClick={()=>setDraft({id:crypto.randomUUID(),supplier_id:"",supplier_name:"",reference:"",ordered_on:today(),due_on:today(),lines:[emptyLine()],total_cents:0,status:"draft"})}>Nova compra</button></div>
      {(!suppliers.some(s=>s.active)||!variants.length)&&<p>Cadastre um fornecedor ativo e um produto para começar.</p>}
      {draft&&<form className="vt-surface ops-form" onSubmit={savePurchase}><h3>Dados da compra</h3><div className="form-grid"><label>Fornecedor<select required value={draft.supplier_id} onChange={e=>setDraft({...draft,supplier_id:e.target.value})}><option value="">Selecione</option>{suppliers.filter(s=>s.active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>Nota ou referência<input maxLength={100} value={draft.reference} onChange={e=>setDraft({...draft,reference:e.target.value})}/></label><label>Data da compra<input type="date" required value={draft.ordered_on} onChange={e=>setDraft({...draft,ordered_on:e.target.value})}/></label><label>Vencimento<input type="date" required min={draft.ordered_on} value={draft.due_on} onChange={e=>setDraft({...draft,due_on:e.target.value})}/></label></div>
      {draft.lines.map((line,index)=><div key={index} className="form-grid ops-line"><label>Produto e variação<select required value={line.variant_id} onChange={e=>setDraft({...draft,lines:draft.lines.map((l,i)=>i===index?{...l,variant_id:e.target.value}:l)})}><option value="">Selecione</option>{variants.map(v=><option key={v.id} value={v.id}>{v.label}</option>)}</select>{line.variant_id&&<span className="product-thumbnail-preview"><ProductThumbnailLabel src={variants.find(v=>v.id===line.variant_id)?.thumbnail}>{variants.find(v=>v.id===line.variant_id)?.label ?? line.name}</ProductThumbnailLabel></span>}</label><label>Quantidade<input type="number" required min={1} max={100000} placeholder="1" value={numberOrBlank(line.quantity)} onChange={e=>setDraft({...draft,lines:draft.lines.map((l,i)=>i===index?{...l,quantity:numberFromDraft(e.target.value)}:l)})}/></label><label>Custo unitário (R$)<input type="number" required min={0} step="0.01" placeholder="0,00" value={numberOrBlank(line.unit_cost_cents/100)} onChange={e=>setDraft({...draft,lines:draft.lines.map((l,i)=>i===index?{...l,unit_cost_cents:numberFromDraft(e.target.value,100)}:l)})}/></label><button className="vt-secondary" type="button" disabled={draft.lines.length===1||busy} onClick={()=>setDraft({...draft,lines:draft.lines.filter((_,i)=>i!==index)})}>Remover item</button></div>)}
      <button className="vt-secondary" type="button" disabled={draft.lines.length>=100||busy} onClick={()=>setDraft({...draft,lines:[...draft.lines,emptyLine()]})}>Adicionar item</button><p><strong>Total: {money(total)}</strong></p><div className="vt-actions"><button className="vt-secondary" type="button" disabled={busy} onClick={()=>setDraft(undefined)}>Cancelar</button><ActionButton type="submit" busy={busy&&operation==="draft"} disabled={busy} feedback={{busyLabel:"Salvando…",errorLabel:"Tentar novamente",failed:operation==="draft"&&!!error}}>Salvar rascunho</ActionButton></div></form>}
      <div className="vt-surface ops-table">{purchases.length?purchases.map(p=><div className="ops-row" key={p.id}><div><strong>{p.supplier_name} · {money(Number(p.total_cents))}</strong><p>{p.ordered_on} · {p.reference||"Sem referência"} · {p.status==="received"?"Recebida":p.status==="cancelled"?"Cancelada":"Rascunho"}</p><details><summary>{p.lines.length} item(ns)</summary>{p.lines.map(l=><p key={l.variant_id}><ProductThumbnailLabel src={variants.find(v=>v.id===l.variant_id)?.thumbnail}>{l.name} · {l.label} · {l.quantity} × {money(l.unit_cost_cents)}</ProductThumbnailLabel></p>)}</details></div>{p.status==="draft"&&<div className="vt-actions"><button className="vt-secondary" type="button" disabled={busy} onClick={()=>setDraft(p)}>Editar</button><ActionButton type="button" variant="secondary" busy={busy&&operation===p.id+":cancel"} disabled={busy} feedback={{busyLabel:"Cancelando…"}} onClick={()=>finish(p,"cancel")}>Cancelar</ActionButton><ActionButton type="button" busy={busy&&operation===p.id+":receive"} disabled={busy} feedback={{busyLabel:"Registrando…"}} onClick={()=>finish(p,"receive")}>Receber</ActionButton></div>}</div>):<p>Nenhuma compra registrada.</p>}</div>
    </>}
  </section>;
}
