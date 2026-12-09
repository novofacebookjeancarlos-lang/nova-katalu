import {useRef,useState,type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ActionButton,InlineStatus} from "../../ui/vitrina/primitives";
import {WorkspaceDrawer} from "../../ui/vitrina/workspace-drawer";
import {money} from "../../lib/brand";
import type {SalesMode} from "../../lib/catalog";
import type {Category,MerchantProduct} from "./types";
import {bulkError,parseBulkNumber,parseBulkPreview,monetaryActions,percentageActions,quantityActions,priceActions,type BulkAction,type BulkValues,type BulkPreview} from "./bulk-product-contract";

const groups:{label:string;actions:{id:BulkAction;label:string}[]}[]=[
 {label:"Preços e promoções",actions:[
  {id:"discount_percent",label:"Aplicar desconto em %"},
  {id:"discount_amount",label:"Descontar um valor em R$"},
  {id:"discount_price",label:"Definir preço promocional"},
  {id:"discount_remove",label:"Remover promoções"},
  {id:"price_set",label:"Definir preço normal"},
  {id:"price_percent",label:"Aumentar ou reduzir preços em %"},
  {id:"price_delta",label:"Aumentar ou reduzir preços em R$"},
  {id:"cost_set",label:"Definir custo unitário"},
  {id:"cost_clear",label:"Limpar custo unitário"},
 ]},
 {label:"Estoque",actions:[
  {id:"stock_empty",label:"Repor somente variações sem estoque"},
  {id:"stock_set",label:"Definir saldo de cada variação"},
  {id:"stock_delta",label:"Adicionar ou retirar unidades"},
 ]},
 {label:"Informações e publicação",actions:[
  {id:"category",label:"Alterar categoria"},
  {id:"description",label:"Substituir descrição"},
  {id:"name_prefix",label:"Adicionar texto no início do nome"},
  {id:"name_suffix",label:"Adicionar texto no final do nome"},
  {id:"visibility",label:"Exibir ou ocultar produtos"},
 ]},
];
const dimFields=[["width_cm","Largura (cm)",1,.01],["height_cm","Altura (cm)",1,.01],["length_cm","Comprimento (cm)",1,.01],["weight_kg","Peso (kg)",.001,.001]] as const;
type DimKey=typeof dimFields[number][0];
const emptyDimensions={width_cm:"",height_cm:"",length_cm:"",weight_kg:""};
function describe(value:unknown,action:BulkAction,categories:Category[]){
 if(value==null)return "Não informado";
 if(priceActions.includes(action)&&typeof value==="number")return money(value);
 if(action==="category")return categories.find(x=>x.id===value)?.name??"Sem categoria";
 if(action==="visibility")return value?"Ativo":"Oculto";
 if(action==="shipping"&&Array.isArray(value))return value.slice(0,3).join(" × ")+" cm · "+value[3]+" kg";
 return String(value)||"Vazio";
}

export function BulkProductEditor({db,shop,products,categories,salesMode,initialVisible,onClose,onSaved}:{
 db:SupabaseClient;shop:string;products:MerchantProduct[];categories:Category[];salesMode:SalesMode;initialVisible?:boolean;
 onClose:()=>void;onSaved:(result:BulkPreview)=>Promise<void>;
}){
 const [action,setAction]=useState<BulkAction>(initialVisible===undefined?"discount_percent":"visibility");
 const [value,setValue]=useState(""),[text,setText]=useState(""),[category,setCategory]=useState("");
 const [visible,setVisible]=useState(initialVisible??true),[missingOnly,setMissingOnly]=useState(false),[dims,setDims]=useState(emptyDimensions);
 const [preview,setPreview]=useState<BulkPreview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [uncertain,setUncertain]=useState(false);
 const operation=useRef<{id:string;values:BulkValues;action:BulkAction}|null>(null);
 const ids=products.map(p=>p.id);
 const numeric=monetaryActions.includes(action)||percentageActions.includes(action)||quantityActions.includes(action);
 const stock=quantityActions.includes(action);
 const promotion=action.startsWith("discount_");
 const fieldLabel=percentageActions.includes(action)?"Percentual (%)":stock?"Quantidade por variação":action==="discount_amount"?"Valor de desconto (R$)":action==="discount_price"?"Novo preço promocional (R$)":"Valor (R$)";
 const textAction=action==="description"||action==="name_prefix"||action==="name_suffix";
 function payload():BulkValues|null{
  if(numeric){const n=parseBulkNumber(value,action);return n===null?null:{value:n};}
  if(action==="category")return {categoryId:category||null};
  if(textAction)return action!=="description"&&!text.trim()?null:{text};
  if(action==="visibility")return {visible};
  if(action==="shipping"){
   const result:BulkValues={missingOnly};
   for(const [key,,min,step] of dimFields){
    const n=Number(dims[key].replace(",","."));
    if(!dims[key].trim()||!Number.isFinite(n)||n<min||n>1000||Math.abs(n/step-Math.round(n/step))>1e-6)return null;
    result[key]=n;
   }
   return result;
  }
  return {};
 }
 async function inspect(event:FormEvent){
  event.preventDefault();if(busy||uncertain||!ids.length)return;
  const values=payload();
  if(values===null){setError("Preencha os campos com valores válidos.");return;}
  if(ids.length>2000){setError("Selecione até 2.000 produtos por edição.");return;}
  const next={id:crypto.randomUUID(),values,action};
  operation.current=next;setBusy(true);setError("");setPreview(null);
  try{
   const {data,error:failure}=await db.rpc("merchant_bulk_edit_products",{p_store:shop,p_products:ids,p_operation:next.id,p_action:next.action,p_values:next.values,p_apply:false,p_preview_token:null});
   if(failure){setError(bulkError(failure.code,failure.message));return;}
   setPreview(parseBulkPreview(data,ids.length,false));
  }catch{setError("Não foi possível calcular a prévia. Confira a conexão e tente novamente.");}
  finally{setBusy(false);}
 }
 async function apply(){
  if(busy||!preview||!operation.current)return;
  const next=operation.current;
  setBusy(true);setError("");
  let confirmed:BulkPreview|null=null;
  try{
   const {data,error:failure}=await db.rpc("merchant_bulk_edit_products",{p_store:shop,p_products:ids,p_operation:next.id,p_action:next.action,p_values:next.values,p_apply:true,p_preview_token:preview.token});
   if(failure){
    setError(bulkError(failure.code,failure.message));
    if(["40001","22023","42501","22P02"].includes(failure.code)){setUncertain(false);setPreview(null);operation.current=null;}
    else setUncertain(true);
    return;
   }
   confirmed=parseBulkPreview(data,ids.length,true);
  }catch{setUncertain(true);setError("A resposta não foi confirmada. Tente confirmar novamente: a mesma edição não será aplicada duas vezes.");}
  finally{setBusy(false);}
  if(confirmed){setUncertain(false);await onSaved(confirmed);}
 }
 const invalid=payload()===null||ids.length>2000;
 return <WorkspaceDrawer title="Editar em massa" description={ids.length+" produtos selecionados · altere apenas os campos escolhidos."} busy={busy||uncertain} onClose={onClose}>
  {!preview?<form onSubmit={event=>void inspect(event)}>
   <fieldset className="vt-entry-fields" disabled={busy}>
    <label>O que deseja editar?<select value={action} onChange={e=>{setAction(e.target.value as BulkAction);setValue("");setError("");}}>
     {groups.map(group=><optgroup key={group.label} label={group.label}>{group.actions.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</optgroup>)}
     {salesMode==="storefront"&&<optgroup label="Frete"><option value="shipping">Peso e dimensões</option></optgroup>}
    </select></label>
    {numeric&&<label>{fieldLabel}<input required type="number" step={stock?"1":"0.01"} inputMode={stock?"numeric":"decimal"} value={value} onChange={e=>setValue(e.target.value)} placeholder={action==="discount_percent"?"Ex.: 20":stock?"Ex.: 10":"Ex.: 10,00"}/></label>}
    {promotion&&<p>Os descontos são calculados sobre o preço normal, inclusive os preços próprios das variações. Remover promoções restaura os preços originais.</p>}
    {action.startsWith("price_")&&<p>Altera o preço normal, inclusive preços próprios das variações. Promoções atuais serão removidas.</p>}
    {(action==="price_percent"||action==="price_delta"||action==="stock_delta")&&<p>Use um valor positivo para aumentar ou negativo para reduzir.</p>}
    {stock&&<p>{action==="stock_empty"?"Somente variações com saldo zero serão alteradas.":"A quantidade é aplicada individualmente a cada variação, respeitando as reservas de pedidos."}</p>}
    {action==="category"&&<label>Nova categoria<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">Sem categoria</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
    {textAction&&<label>{action==="description"?"Nova descrição":"Texto a adicionar"}{action==="description"?<textarea rows={5} value={text} maxLength={10000} onChange={e=>setText(e.target.value)}/>:<input value={text} maxLength={120} onChange={e=>setText(e.target.value)}/>}</label>}
    {action==="description"&&<p>O texto atual será substituído. Deixe vazio para limpar as descrições selecionadas.</p>}
    {action==="visibility"&&<label>Publicação<select value={String(visible)} onChange={e=>setVisible(e.target.value==="true")}><option value="true">Exibir na vitrine</option><option value="false">Ocultar da vitrine</option></select></label>}
    {action==="shipping"&&<><p>As mesmas medidas de embalagem serão usadas para todas as variações dos produtos selecionados, no cálculo de frete.</p>
     <div className="form-grid">{dimFields.map(([key,label,min,step])=><label key={key}>{label}<input type="number" min={min} max="1000" step={step} required value={dims[key]} onChange={e=>setDims(current=>({...current,[key as DimKey]:e.target.value}))}/></label>)}</div>
     <label className="vt-option"><input type="checkbox" checked={missingOnly} onChange={e=>setMissingOnly(e.target.checked)}/> Preencher apenas produtos sem medidas cadastradas</label></>}
    {ids.length>2000&&<InlineStatus tone="warning">Selecione até 2.000 produtos por edição.</InlineStatus>}
   </fieldset>
   {error&&<InlineStatus tone="danger">{error}</InlineStatus>}
   <footer><ActionButton type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancelar</ActionButton><ActionButton type="submit" busy={busy} disabled={invalid}>Conferir alterações</ActionButton></footer>
  </form>:<>
   <h3>Confira antes de aplicar</h3>
   <p>{preview.affectedProducts} produtos abrangidos{preview.affectedVariants>0?` · ${preview.affectedVariants} variações com alteração`:""}. {preview.affectedProducts===0?"Nenhum produto atende aos critérios.":"Nenhuma alteração foi salva ainda."}</p>
   {preview.examples.length>0&&<div className="vt-table-scroll" role="region" aria-label="Prévia das alterações"><table className="vt-table"><thead><tr><th scope="col">Produto / variação</th><th scope="col">Antes</th><th scope="col">Depois</th></tr></thead><tbody>{preview.examples.map((row,i)=><tr key={i}><th scope="row">{row.name}</th><td>{describe(row.before,action,categories)}</td><td>{describe(row.after,action,categories)}</td></tr>)}</tbody></table></div>}
   {error&&<InlineStatus tone="danger">{error}</InlineStatus>}
   <footer><ActionButton type="button" variant="secondary" disabled={busy||uncertain} onClick={()=>{setPreview(null);setError("");}}>Voltar</ActionButton><ActionButton type="button" busy={busy} disabled={preview.affectedProducts===0&&!uncertain} onClick={()=>void apply()}>{uncertain?"Confirmar novamente":"Aplicar alterações"}</ActionButton></footer>
  </>}
 </WorkspaceDrawer>;
}
