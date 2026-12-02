import type {SupabaseClient} from "@supabase/supabase-js";
import type {CreationProposal,Proposal} from "./contracts";
import {centsBRL} from "./contracts";
import {actionInput,type ActionInput,type PreparedAction} from "./actions";

async function row(db:SupabaseClient,shop:string,table:string,id:string,fields:string){
 const {data,error}=await db.from(table).select(fields).eq("store_id",shop).eq("id",id).maybeSingle();
 if(error||!data)throw Error("AI_NOT_FOUND");
 return data as unknown as Record<string,string|number|boolean|null>;
}
const display=(value:unknown)=>value===true?"Sim":value===false?"Não":value==null?"—":String(value);
const fieldNames:Record<string,string>={name:"Nome",description:"Descrição",price_cents:"Preço",visible:"Visível na loja"};
export async function prepareAction(db:SupabaseClient,shop:string,proposal:CreationProposal|ActionInput|null):Promise<Proposal|null>{
 if(!proposal||proposal.action==="create_category"||proposal.action==="create_product")return proposal;
 const p=actionInput.parse(proposal),details:PreparedAction["details"]=[];
 const add=(label:string,before:unknown,after:unknown)=>details.push({label,before:display(before),after:display(after)});
 if(p.action==="edit_product"){
  const current=await row(db,shop,"products",p.target_id,"name,description,price_cents,visible,sale_price_cents");
  if(p.patch.price_cents!==undefined&&current.sale_price_cents!==null&&Number(current.sale_price_cents)>=p.patch.price_cents)throw Error("AI_PROMO_PRICE");
  const expected:PreparedAction["expected"]={};
  for(const [key,value] of Object.entries(p.patch)){
   if(current[key]===undefined)throw Error("AI_INPUT");
   expected[key]=current[key]!;
   if(key==="price_cents")add(fieldNames[key]!,centsBRL(Number(current[key])),centsBRL(Number(value)));
   else add(fieldNames[key]??key,current[key],value);
  }
  if(p.patch.price_cents!==undefined)expected.sale_price_cents=current.sale_price_cents??null;
  return {...p,target_name:String(current.name),expected,details};
 }
 if(p.action==="rename_category"){
  const current=await row(db,shop,"categories",p.target_id,"name");
  add("Nome",current.name,p.name);
  return {...p,target_name:String(current.name),expected:{name:current.name!},details};
 }
 if(p.action==="adjust_stock"){
  const current=await row(db,shop,"variants",p.target_id,"label,stock,product_id");
  const product=await row(db,shop,"products",String(current.product_id),"name");
  const next=Number(current.stock)+p.delta;
  if(next<0||next>2147483647)throw Error("AI_STOCK");
  add("Estoque",current.stock,next);add("Movimentação","—",p.delta>0?"+"+p.delta:String(p.delta));add("Motivo","—",p.reason);
  return {...p,target_name:String(product.name)+" · "+String(current.label),expected:{stock:current.stock!},details};
 }
 const current=await row(db,shop,"orders",p.target_id,"order_code,channel,status,confirmed_at,total_cents");
 if(current.channel!=="whatsapp"||current.status!=="requested"||(p.action==="confirm_order"&&current.confirmed_at!==null))throw Error("AI_ORDER");
 add("Pedido",current.confirmed_at?"Confirmado":"Pendente",p.action==="cancel_order"?"Cancelado":"Confirmado");
 add("Total",centsBRL(Number(current.total_cents)),centsBRL(Number(current.total_cents)));
 add("Estoque","—",p.action==="confirm_order"?"Baixar estoque do pedido":current.confirmed_at?"Devolver estoque do pedido":"Sem movimentação");
 return {...p,target_name:"Pedido "+String(current.order_code??p.target_id.slice(0,8)),expected:{status:current.status!,confirmed_at:current.confirmed_at??null},details};
}
