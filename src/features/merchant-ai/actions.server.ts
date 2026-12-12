import type {SupabaseClient} from "@supabase/supabase-js";
import type {Proposal} from "./contracts";
export async function actionContext(db:SupabaseClient,shop:string,prompt:string){
 const text=prompt.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const orders=/\b(pedido|pedidos|venda|vendas|confirmar|cancelar)\b/.test(text);
 const stock=/\b(estoque|variacao|variacoes|unidade|unidades|repor|reposicao|quantidade)\b/.test(text);
 const productAction=/\b(editar|edite|alterar|altere|mudar|mude|atualizar|atualize|preco|ocultar|publicar|renomear|desconto)\b/.test(text);
 const [products,variants,orderRows]=await Promise.all([
  productAction?db.from("products").select("id,name,price_cents,visible").eq("store_id",shop).order("name").limit(50):Promise.resolve({data:[],error:null}),
  stock?db.from("variants").select("id,product_id,label,stock,price_cents,products!inner(name)").eq("store_id",shop).eq("products.store_id",shop).limit(50):Promise.resolve({data:[],error:null}),
  orders?db.from("orders").select("id,order_code,status,confirmed_at,total_cents,created_at").eq("store_id",shop).eq("channel","whatsapp").order("created_at",{ascending:false}).limit(50):Promise.resolve({data:[],error:null})
 ]);
 if(products.error||variants.error||orderRows.error)throw Error("AI_DB");
 return {products:products.data??[],variants:variants.data??[],orders:orderRows.data??[],limits:{products:50,variants:50,orders:50}};
}
// The model never supplies a trusted snapshot. Resolve it again with the merchant JWT and tenant filter.
export async function verifyAction(db:SupabaseClient,shop:string,proposal:Proposal|null):Promise<Proposal|null>{
 if(!proposal||!("target_id" in proposal))return proposal;
 if(proposal.action==="update_product"){
  const {data,error}=await db.from("products").select("id,name,description,price_cents,visible").eq("store_id",shop).eq("id",proposal.target_id).maybeSingle();
  if(error||!data)throw Error("AI_TARGET");
  return {...proposal,target_label:data.name,expected:{name:data.name,description:data.description,price_cents:data.price_cents,visible:data.visible}};
 }
 if(proposal.action==="adjust_stock"){
  const {data,error}=await db.from("variants").select("id,label,stock,product_id").eq("store_id",shop).eq("id",proposal.target_id).maybeSingle();
  if(error||!data||data.stock+proposal.stock_delta<0||data.stock+proposal.stock_delta>2147483647)throw Error("AI_TARGET");
  const product=await db.from("products").select("name").eq("store_id",shop).eq("id",data.product_id).maybeSingle();
  if(product.error||!product.data)throw Error("AI_TARGET");
  return {...proposal,target_label:product.data.name+" · "+data.label,expected:{stock:data.stock}};
 }
 const {data,error}=await db.from("orders").select("id,order_code,status,confirmed_at,total_cents").eq("store_id",shop).eq("channel","whatsapp").eq("id",proposal.target_id).maybeSingle();
 if(error||!data||data.status!=="requested"||(proposal.action==="confirm_order"&&data.confirmed_at))throw Error("AI_TARGET");
 return {...proposal,target_label:data.order_code??data.id,expected:{status:data.status,confirmed_at:data.confirmed_at,total_cents:data.total_cents}};
}
