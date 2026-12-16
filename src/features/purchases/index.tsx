import {useActionLock} from "../../ui/vitrina/primitives";
import { UiIsland, Stack, PageHeader, Button, Input, Select, Choice, Skeleton, InlineNotice } from "../../ui";
import { EntityIdentity } from "../../ui/patterns/layout";
import { ResilientImage } from "../storefront/shared/resilient-image";
import { Package } from "lucide-react";
import { numberOrBlank,numberFromDraft } from "../../lib/numeric-input";

import { productPhoto } from "../../lib/product-photo";
import { useEffect,useState,type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { money } from "../../lib/brand";
import type { Product } from "../../lib/catalog";
import { userErrorMessage } from "../../lib/user-errors";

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
  return <UiIsland><Stack><PageHeader title="Compras e fornecedores" description="Organize entradas de mercadoria e acompanhe seus compromissos."/>
    <div className="ui-card"><div className="pt-workspace-actions"><Button type="button" variant="secondary" onClick={()=>{setTab("compras");setSupplier(undefined)}}>Compras</Button><Button type="button" variant="secondary" onClick={()=>{setTab("fornecedores");setDraft(undefined)}}>Fornecedores</Button></div></div>
    {error&&<p role="alert" className="ui-field-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {loading?<Skeleton label="Carregando compras e fornecedores"/>:tab==="fornecedores"?<>
      <div className="pt-workspace-actions"><h2 className="ui-card-title">Fornecedores · {suppliers.length}</h2><Button type="button" disabled={busy} onClick={()=>setSupplier({active:true})}>Novo fornecedor</Button></div>
      {supplier&&<form className="ui-card" onSubmit={saveSupplier}><h3>{supplier.id?"Editar fornecedor":"Novo fornecedor"}</h3><div className="pt-form-grid">
        {([["name","Nome"],["document","CPF/CNPJ"],["email","E-mail"],["phone","Telefone"],["notes","Observações"]] as const).map(([key,label])=><label className="pt-form-label" key={key}>{label}<Input required={key==="name"} type={key==="email"?"email":"text"} maxLength={key==="notes"?1000:key==="email"?254:key==="document"?30:key==="phone"?40:150} value={supplier[key]??""} onChange={e=>setSupplier({...supplier,[key]:e.target.value})}/></label>)}
        <label className="pt-form-label"><Input type="checkbox" checked={supplier.active??true} onChange={e=>setSupplier({...supplier,active:e.target.checked})}/> Ativo</label></div><div className="pt-workspace-actions"><Button type="button" variant="secondary" disabled={busy} onClick={()=>setSupplier(undefined)}>Cancelar</Button><Button type="submit" busy={busy&&operation==="supplier"} disabled={busy} feedback={{busyLabel:"Salvando…",errorLabel:"Tentar novamente",failed:operation==="supplier"&&!!error}}>Salvar fornecedor</Button></div></form>}
      <div className="ui-card">{suppliers.length?suppliers.map(s=><div className="pt-workspace-actions" key={s.id}><div><strong>{s.name}</strong><p>{s.active?"Ativo":"Inativo"} · {s.phone||s.email||"Sem contato"}</p></div><Button variant="secondary" type="button" disabled={busy} onClick={()=>setSupplier(s)}>Editar</Button></div>):<p>Nenhum fornecedor cadastrado.</p>}</div>
    </>:<>
      <div className="pt-stat-grid"><div className="pt-stat-tile"><small>Compras recebidas (últimas 100)</small><strong className="pt-stat-value">{received.length}</strong></div><div className="pt-stat-tile"><small>Total recebido (últimas 100)</small><strong className="pt-stat-value">{money(received.reduce((sum,p)=>sum+Number(p.total_cents),0))}</strong></div></div>
      <div className="pt-workspace-actions"><h2 className="ui-card-title">Histórico de compras</h2><Button disabled={busy||!suppliers.some(s=>s.active)||!variants.length} onClick={()=>setDraft({id:crypto.randomUUID(),supplier_id:"",supplier_name:"",reference:"",ordered_on:today(),due_on:today(),lines:[emptyLine()],total_cents:0,status:"draft"})}>Nova compra</Button></div>
      {(!suppliers.some(s=>s.active)||!variants.length)&&<p>Cadastre um fornecedor ativo e um produto para começar.</p>}
      {draft&&<form className="ui-card" onSubmit={savePurchase}><h3>Dados da compra</h3><div className="pt-form-grid"><label className="pt-form-label">Fornecedor<Select required value={draft.supplier_id} onChange={e=>setDraft({...draft,supplier_id:e.target.value})}><option value="">Selecione</option>{suppliers.filter(s=>s.active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</Select></label><label className="pt-form-label">Nota ou referência<Input maxLength={100} value={draft.reference} onChange={e=>setDraft({...draft,reference:e.target.value})}/></label><label className="pt-form-label">Data da compra<Input type="date" required value={draft.ordered_on} onChange={e=>setDraft({...draft,ordered_on:e.target.value})}/></label><label className="pt-form-label">Vencimento<Input type="date" required min={draft.ordered_on} value={draft.due_on} onChange={e=>setDraft({...draft,due_on:e.target.value})}/></label></div>
      {draft.lines.map((line,index)=><div key={index} className="pt-form-grid"><label className="pt-form-label">Produto e variação<Select required value={line.variant_id} onChange={e=>setDraft({...draft,lines:draft.lines.map((l,i)=>i===index?{...l,variant_id:e.target.value}:l)})}><option value="">Selecione</option>{variants.map(v=><option key={v.id} value={v.id}>{v.label}</option>)}</Select>{line.variant_id&&<span className="pt-stack"><EntityIdentity image={<ResilientImage sources={(variants.find(v=>v.id===line.variant_id)?.thumbnail)?[(variants.find(v=>v.id===line.variant_id)?.thumbnail)!]:[]} alt="" className="pt-entity-image" fallback={<Package size={18} aria-hidden="true"/>}/>}>{variants.find(v=>v.id===line.variant_id)?.label ?? line.name}</EntityIdentity></span>}</label><label className="pt-form-label">Quantidade<Input type="number" required min={1} max={100000} placeholder="1" value={numberOrBlank(line.quantity)} onChange={e=>setDraft({...draft,lines:draft.lines.map((l,i)=>i===index?{...l,quantity:numberFromDraft(e.target.value)}:l)})}/></label><label className="pt-form-label">Custo unitário (R$)<Input type="number" required min={0} step="0.01" placeholder="0,00" value={numberOrBlank(line.unit_cost_cents/100)} onChange={e=>setDraft({...draft,lines:draft.lines.map((l,i)=>i===index?{...l,unit_cost_cents:numberFromDraft(e.target.value,100)}:l)})}/></label><Button variant="secondary" type="button" disabled={draft.lines.length===1||busy} onClick={()=>setDraft({...draft,lines:draft.lines.filter((_,i)=>i!==index)})}>Remover item</Button></div>)}
      <Button variant="secondary" type="button" disabled={draft.lines.length>=100||busy} onClick={()=>setDraft({...draft,lines:[...draft.lines,emptyLine()]})}>Adicionar item</Button><p><strong>Total: {money(total)}</strong></p><div className="pt-workspace-actions"><Button variant="secondary" type="button" disabled={busy} onClick={()=>setDraft(undefined)}>Cancelar</Button><Button type="submit" busy={busy&&operation==="draft"} disabled={busy} feedback={{busyLabel:"Salvando…",errorLabel:"Tentar novamente",failed:operation==="draft"&&!!error}}>Salvar rascunho</Button></div></form>}
      <div className="ui-card">{purchases.length?purchases.map(p=><div className="pt-workspace-actions" key={p.id}><div><strong>{p.supplier_name} · {money(Number(p.total_cents))}</strong><p>{p.ordered_on} · {p.reference||"Sem referência"} · {p.status==="received"?"Recebida":p.status==="cancelled"?"Cancelada":"Rascunho"}</p><details><summary>{p.lines.length} item(ns)</summary>{p.lines.map(l=><p key={l.variant_id}><EntityIdentity image={<ResilientImage sources={(variants.find(v=>v.id===l.variant_id)?.thumbnail)?[(variants.find(v=>v.id===l.variant_id)?.thumbnail)!]:[]} alt="" className="pt-entity-image" fallback={<Package size={18} aria-hidden="true"/>}/>}>{l.name} · {l.label} · {l.quantity} × {money(l.unit_cost_cents)}</EntityIdentity></p>)}</details></div>{p.status==="draft"&&<div className="pt-workspace-actions"><Button variant="secondary" type="button" disabled={busy} onClick={()=>setDraft(p)}>Editar</Button><Button type="button" variant="secondary" busy={busy&&operation===p.id+":cancel"} disabled={busy} feedback={{busyLabel:"Cancelando…"}} onClick={()=>finish(p,"cancel")}>Cancelar</Button><Button type="button" busy={busy&&operation===p.id+":receive"} disabled={busy} feedback={{busyLabel:"Registrando…"}} onClick={()=>finish(p,"receive")}>Receber</Button></div>}</div>):<p>Nenhuma compra registrada.</p>}</div>
    </>}
  </Stack></UiIsland>;
}
