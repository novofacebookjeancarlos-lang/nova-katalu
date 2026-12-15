import {useState,type FormEvent} from "react";
import "../../ui/vitrina/workspace-list.css";
import type {SupabaseClient} from "@supabase/supabase-js";
import {WorkspaceDrawer} from "../../ui/vitrina/workspace-drawer";
import {ActionButton,InlineStatus} from "../../ui/vitrina/primitives";
import {deleteSelectedProducts} from "./bulk-product-delete";
import {money} from "../../lib/brand";
import {emptyMeasures,readShippingMeasures,ShippingMeasureFields} from "./product-shipping-fields";
import type {MerchantProduct} from "./types";

const operations=[
 ["promo_percent","Promoção: desconto em %"],["promo_fixed","Promoção: desconto em R$"],["promo_clear","Remover promoções"],
 ["price_set","Definir preço normal"],["price_discount_percent","Reduzir preço normal em %"],["price_discount_fixed","Reduzir preço normal em R$"],
 ["price_increase_percent","Aumentar preço normal em %"],["price_increase_fixed","Aumentar preço normal em R$"],["shipping","Peso e dimensões para frete"],["delete","Excluir produtos definitivamente"],
] as const;
type Operation=typeof operations[number][0];
const errors:Record<string,string>={
 BULK_PRICE_INVALID:"A alteração deixaria algum preço inválido. Confira o desconto ou valor informado.",
 BULK_AMOUNT_INVALID:"Informe um valor válido para a alteração.",
 BULK_DIMENSIONS_INVALID:"Confira as quatro medidas do produto.",
 BULK_SELECTION_CHANGED:"A lista de produtos mudou. Atualize e selecione novamente.",
 BULK_ACCESS_DENIED:"Sua loja não tem acesso a esta operação.",
 BULK_TENANT_DENIED:"Não foi possível confirmar a seleção.",
};
export function BulkProductEditor({db,shop,products:candidates,close,onSaved,deleteOnly=false}:{db:SupabaseClient;shop:string;products:Pick<MerchantProduct,"id"|"name"|"price_cents">[];close:()=>void;onSaved:(message:string)=>Promise<void>;deleteOnly?:boolean}){
 const [excluded,setExcluded]=useState<string[]>([]);
 const products=candidates.filter(product=>!excluded.includes(product.id));
 const [operation,setOperation]=useState<Operation>(deleteOnly?"delete":"promo_percent");
 const [amount,setAmount]=useState("");
 const [measures,setMeasures]=useState(emptyMeasures);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [confirmed,setConfirmed]=useState(false);
 const [processed,setProcessed]=useState(0);
 const deleting=operation==="delete";
 const percent=operation.endsWith("_percent");
 const shipping=operation==="shipping";
 const clear=operation==="promo_clear";
 const promotion=operation==="promo_percent"||operation==="promo_fixed";
 const numeric=Number(amount.replace(",","."));
 function nextPrice(cents:number){
  if(!Number.isFinite(numeric)||numeric<=0)return null;
  if(operation==="price_set")return Math.round(numeric*100);
  if(operation.endsWith("_percent"))return Math.round(cents*(operation.startsWith("price_increase")?100+numeric:100-numeric)/100);
  return cents+Math.round(numeric*100)*(operation.startsWith("price_increase")?1:-1);
 }
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy||!products.length)return;
  setError("");
  if(deleting){
   if(!confirmed)return;
   setBusy(true);setProcessed(0);
   try{
    const result=await deleteSelectedProducts(db,shop,products.map(p=>p.id),setProcessed);
    const blocked=products.filter(p=>result.blocked.includes(p.id));
    const blockedNames=blocked.slice(0,3).map(p=>p.name).join(", ");
    const message=[
     result.deleted.length+" produto(s) excluído(s).",
     blocked.length?blocked.length+" protegido(s) por histórico/vínculo ou tarefa em andamento: "+blockedNames+(blocked.length>3?" e outros.":".")+" Use Arquivar se necessário.":"",
     result.missing.length?result.missing.length+" já não constavam na loja.":"",
     result.unconfirmed?result.unconfirmed+" sem confirmação; atualize a lista antes de repetir.":"",
     result.cleanupPending?"A limpeza das imagens restantes será recuperada automaticamente.":"",
    ].filter(Boolean).join(" ");
    if(!result.deleted.length&&!result.missing.length&&!result.unconfirmed){setError(message);return;}
    await onSaved(message);
   }catch{setError("Não foi possível confirmar a exclusão. Atualize a lista antes de repetir.");}
   finally{setBusy(false);setConfirmed(false);}
   return;
  }
  let shippingValues;
  try{
   if(shipping){shippingValues=readShippingMeasures(measures);if(!shippingValues)throw Error("Preencha peso, altura, largura e comprimento.");}
   else if(!clear&&(!amount.trim()||!Number.isFinite(numeric)||numeric<=0||(percent&&numeric>100)))throw Error("Informe um valor válido.");
  }catch(e){setError(e instanceof Error?e.message:"Confira os campos.");return;}
  setBusy(true);
  try{
   const {data,error:saveError}=await db.rpc("merchant_bulk_edit_products",{shop,product_ids:products.map(p=>p.id),operation,amount:shipping||clear?null:numeric,measures:shippingValues??null});
   if(saveError||data!==products.length){setError(Object.entries(errors).find(([key])=>saveError?.message?.includes(key))?.[1]??"Não foi possível confirmar a atualização. Atualize a lista e confira antes de tentar novamente.");return;}
   await onSaved(products.length===1?"Produto atualizado.":products.length+" produtos atualizados.");
  }catch{setError("Não foi possível confirmar a atualização. Confira a lista antes de repetir.");}finally{setBusy(false);}
 }
 return <WorkspaceDrawer title="Editar produtos em massa" description={products.length+" produto(s) selecionado(s)"} busy={busy} onClose={close}>
  <form onSubmit={save} aria-busy={busy}>
   <div className="vt-entry-fields">
    <section className="bulk-selection-review" data-bulk-selection="review" aria-label="Revisar produtos selecionados">
     <div className="bulk-selection-head" data-bulk-selection="head"><strong>Produtos selecionados ({products.length} de {candidates.length})</strong><button type="button" className="vt-secondary" disabled={busy} onClick={()=>{setExcluded(products.length===candidates.length?candidates.map(p=>p.id):[]);setConfirmed(false);}}>{products.length===candidates.length?"Desmarcar todos":"Marcar todos"}</button></div>
     <div className="bulk-selection-list" data-bulk-selection="list">{candidates.map(p=><label data-bulk-choice="" key={p.id}><input type="checkbox" checked={!excluded.includes(p.id)} disabled={busy} onChange={e=>{setExcluded(old=>e.target.checked?old.filter(id=>id!==p.id):[...old,p.id]);setConfirmed(false);}}/><span>{p.name}</span></label>)}</div>
    </section>
    <label>O que deseja alterar?<select value={operation} disabled={busy} onChange={e=>{setOperation(e.target.value as Operation);setAmount("");setError("");setConfirmed(false);}}>{operations.filter(([value])=>!deleteOnly||value==="delete").map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    {deleting?<><InlineStatus tone="warning"><span>Esta ação é irreversível. Exclui produtos, variações, estoque associado e imagens que não estiverem em uso. Pedidos, devoluções e fotos compartilhadas serão preservados.</span></InlineStatus>
     <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> Confirmo a exclusão definitiva de {products.length} produto(s).</label>
     {busy&&<p role="status">{processed} de {products.length} produtos processados.</p>}</>:
     shipping?<><p>As mesmas medidas serão aplicadas aos produtos selecionados. Informe o tamanho e o peso de cada produto já embalado.</p><ShippingMeasureFields values={measures} disabled={busy} change={(key,value)=>setMeasures(old=>({...old,[key]:value}))}/></>:
     clear?<p>Os preços normais serão mantidos e os preços promocionais serão removidos.</p>:
     <><label>{percent?"Percentual (%)":"Valor (R$)"}<input type="number" min="0.01" max={percent?"100":"21474836.47"} step="0.01" value={amount} required disabled={busy} onChange={e=>setAmount(e.target.value)}/></label>
     {promotion?<p>O desconto é aplicado sobre o preço normal de cada produto e das suas variações, sem acumular promoções anteriores.</p>:<p>Altera o preço normal, inclusive os preços próprios das variações, e remove promoções anteriores dos produtos selecionados.</p>}
     {amount.trim()&&numeric>0&&<div className="vt-surface"><strong>Prévia de preços</strong>{products.slice(0,3).map(product=>{const next=nextPrice(product.price_cents);return <p key={product.id}>{product.name}: {money(product.price_cents)} → {next!==null&&next>0&&next<=2147483647?money(next):"Valor inválido"}</p>;})}{products.length>3&&<p>e mais {products.length-3} produto(s).</p>}</div>}</>}
    {error&&<InlineStatus tone="danger">{error}</InlineStatus>}
   </div>
   <footer><button type="button" className="vt-secondary" disabled={busy} onClick={close}>Cancelar</button><ActionButton type="submit" variant={deleting?"danger":"primary"} busy={busy} disabled={busy||!products.length||(deleting&&!confirmed)}>{busy?(deleting?"Excluindo…":"Aplicando…"):deleting?"Excluir definitivamente":"Aplicar alterações"}</ActionButton></footer>
  </form>
 </WorkspaceDrawer>;
}
