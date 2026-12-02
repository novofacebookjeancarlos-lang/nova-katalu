import type {SupabaseClient} from "@supabase/supabase-js";
import type {Proposal} from "./contracts";
export async function actionContext(db:SupabaseClient,shop:string,prompt:string){
 const text=prompt.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const orders=/\b(pedido|pedidos|venda|vendas|confirmar|cancelar)\b/.test(text);
 const stock=/\b(estoque|variacao|variacoes|unidade|unidades|repor|reposicao|quantidade)\b/.test(text);
 const productAction=/\b(editar|edite|alterar|altere|mudar|mude|atualizar|atualize|preco|ocultar|publicar|renomear|desconto)\b/.test(text);
 const categoryAction=/\b(categoria|categorias|colecao|colecoes)\b/.test(text);
 const appearanceAction=/\b(aparencia|vitrine|layout|cor|fonte|tema|headline|banner|botao|arredondamento|nome da loja)\b/.test(text);
 const [products,variants,orderRows,categories,appearance]=await Promise.all([
  productAction?db.from("products").select("id,name,price_cents,visible").eq("store_id",shop).order("name").limit(50):Promise.resolve({data:[],error:null}),
  (stock||/\b(tamanho|tamanhos|variacao|variacoes)\b/.test(text))?db.from("variants").select("id,product_id,label,stock,price_cents,products!inner(name)").eq("store_id",shop).eq("products.store_id",shop).limit(50):Promise.resolve({data:[],error:null}),
  orders?db.from("orders").select("id,order_code,status,confirmed_at,total_cents,created_at").eq("store_id",shop).eq("channel","whatsapp").order("created_at",{ascending:false}).limit(50):Promise.resolve({data:[],error:null}),
  categoryAction?db.from("categories").select("id,name").eq("store_id",shop).order("name").limit(50):Promise.resolve({data:[],error:null}),
  appearanceAction?db.from("stores").select("draft").eq("id",shop).maybeSingle():Promise.resolve({data:null,error:null})
 ]);
 if(products.error||variants.error||orderRows.error||categories.error||appearance.error)throw Error("AI_DB");
 const draft=appearance.data?.draft??{};
 return {products:products.data??[],variants:variants.data??[],orders:orderRows.data??[],categories:categories.data??[],appearance:appearanceAction?Object.fromEntries(["name","headline","accent","font","radius","buttonStyle","layoutId"].map(key=>[key,draft[key]??null])):null,limits:{products:50,variants:50,orders:50,categories:50}};
}
// The model never supplies a trusted snapshot. Resolve it again with the merchant JWT and tenant filter.
export async function verifyAction(db:SupabaseClient,shop:string,proposal:Proposal|null):Promise<Proposal|null>{
 if(!proposal)return null;
 if(proposal.action==="update_appearance"){
  const {data,error}=await db.from("stores").select("draft,published").eq("id",shop).maybeSingle();if(error||!data)throw Error("AI_TARGET");
  const keys=Object.keys(proposal.patch);const snapshot=(theme:Record<string,unknown>)=>Object.fromEntries(keys.map(key=>[key,theme[key]??null]));
  return {...proposal,target_label:String(data.draft?.name??"Minha loja"),expected:{draft:snapshot(data.draft??{}),published:data.published?snapshot(data.published):null}};
 }
 if(!("target_id" in proposal))return proposal;
 if(proposal.action==="update_category"){
  const {data,error}=await db.from("categories").select("name").eq("store_id",shop).eq("id",proposal.target_id).maybeSingle();if(error||!data)throw Error("AI_TARGET");return {...proposal,target_label:data.name,expected:{name:data.name}};
 }
 if(proposal.action==="update_variant"){
  const {data,error}=await db.from("variants").select("label,price_cents,product_id").eq("store_id",shop).eq("id",proposal.target_id).maybeSingle();if(error||!data)throw Error("AI_TARGET");
  const product=await db.from("products").select("name").eq("store_id",shop).eq("id",data.product_id).maybeSingle();if(product.error||!product.data)throw Error("AI_TARGET");
  return {...proposal,target_label:product.data.name+" · "+data.label,expected:{label:data.label,price_cents:data.price_cents}};
 }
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
