import { useActionLock } from "../../ui/vitrina/primitives";
import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Button, Card, DataList, Dialog, Field, Input, Select, State } from "../../ui";
import { WorkspaceActions, WorkspaceForm } from "../../ui/patterns/layout";
import type { Category, Subcategory } from "./types";

type Action = {kind:"new"} | {kind:"edit"|"delete";item:Subcategory};
export function Subcategories({db,shop,categories,refresh,notify}:{db:SupabaseClient;shop:string;categories:Category[];refresh:()=>Promise<boolean>;notify:(message:string)=>void}){
 const [action,setAction]=useState<Action>();
 const [parent,setParent]=useState("");
 const [name,setName]=useState("");
 const [busy,setBusy]=useState(false);
 const lock=useActionLock();
 const [error,setError]=useState("");
 const rows=categories.flatMap(category=>category.subcategories??[]).sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"));
 function open(next:Action){
  setAction(next);setError("");setParent(next.kind==="new"?categories[0]?.id??"":next.item.category_id);
  setName(next.kind==="new"?"":next.item.name);
 }
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!action||busy||!parent||!lock.acquire())return;
  setBusy(true);setError("");
  try{
   const {error}=await db.rpc("commercial_subcategory_mutation",{shop,mutation:action.kind,category_id:parent,subcategory_id:action.kind==="new"?null:action.item.id,subcategory_name:action.kind==="delete"?null:name.trim()});
   if(error){setError(error.code==="23505"?"Já existe uma subcategoria com esse nome nesta categoria.":"Não foi possível concluir. Confira os dados e tente novamente.");return;}
   setAction(undefined);notify(action.kind==="delete"?"Subcategoria excluída. Os produtos permanecem na categoria principal.":"Subcategoria salva.");await refresh();
  }catch{setError("Não foi possível concluir. Tente novamente.");}finally{lock.release();setBusy(false);}
 }
 return <Card title="Subcategorias" description="Organize os produtos dentro de cada categoria principal.">
  <WorkspaceActions><Button variant="primary" disabled={!categories.length} onClick={()=>open({kind:"new"})}>Nova subcategoria</Button></WorkspaceActions>
  {rows.length?<DataList caption="Lista de subcategorias" rows={rows} rowKey={item=>item.id} columns={[
   {key:"parent",label:"Categoria principal",render:item=>categories.find(category=>category.id===item.category_id)?.name??"—"},
   {key:"name",label:"Subcategoria",render:item=>item.name},
   {key:"actions",label:"Ações",render:item=><WorkspaceActions><Button onClick={()=>open({kind:"edit",item})}>Editar</Button><Button variant="danger" onClick={()=>open({kind:"delete",item})}>Excluir</Button></WorkspaceActions>}
  ]}/>:<State kind="empty" title="Nenhuma subcategoria cadastrada" description={categories.length?"Crie uma subcategoria e selecione a categoria principal.":"Cadastre uma categoria principal primeiro."}/>}
  {action&&<Dialog open title={action.kind==="new"?"Nova subcategoria":action.kind==="edit"?"Editar subcategoria":"Excluir subcategoria"} busy={busy} onClose={()=>{if(!busy)setAction(undefined);}}>
   <WorkspaceForm onSubmit={submit}>
    {action.kind==="delete"?<p>Excluir <strong>{action.item.name}</strong>? Os produtos continuarão na categoria principal.</p>:<>
     <Field label="Categoria principal"><Select required value={parent} disabled={busy||action.kind==="edit"} onChange={event=>setParent(event.target.value)}>{categories.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
     <Field label="Nome da subcategoria"><Input required maxLength={100} value={name} disabled={busy} onChange={event=>setName(event.target.value)}/></Field>
    </>}
    {error&&<p className="ui-field-error" role="alert">{error}</p>}
    <WorkspaceActions><Button type="button" disabled={busy} onClick={()=>setAction(undefined)}>Cancelar</Button><Button type="submit" busy={busy} variant={action.kind==="delete"?"danger":"primary"}>{action.kind==="delete"?"Excluir":"Salvar subcategoria"}</Button></WorkspaceActions>
   </WorkspaceForm>
  </Dialog>}
 </Card>;
}
