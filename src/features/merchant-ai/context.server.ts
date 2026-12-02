import type {SupabaseClient} from "@supabase/supabase-js";
import {saoPauloDate} from "../platform-subscription/access-status";
export async function merchantContext(admin:SupabaseClient,scoped:SupabaseClient,shop:string,mode:string,prompt:string){
 const [categories,products,variants]=await Promise.all([
  admin.from("categories").select("id,name").eq("store_id",shop).order("name").limit(100),
  admin.from("products").select("id,name,description,price_cents,sale_price_cents,visible,category_id").eq("store_id",shop).order("name").limit(50),
  admin.from("variants").select("id,product_id,label,stock,price_cents").eq("store_id",shop).order("label").limit(120)
 ]);
 if(categories.error||products.error||variants.error)throw Error("AI_DB");
 const result:Record<string,unknown>={categories:categories.data,products:(products.data??[]).map(p=>({...p,description:String(p.description??"").slice(0,150)})),variants:variants.data,limits:"Até 50 produtos, 120 variações e 100 categorias; não representam necessariamente o catálogo inteiro."};
 const wantsSales=/pedid|vend|fatur|financ|despes|receit|lucro|client|compr|cancel|confirm/i.test(prompt);
 if(wantsSales){
  const today=saoPauloDate(),start=today.slice(0,8)+"01";
  const [orders,customers,finance]=await Promise.all([
   admin.from("orders").select("id,order_code,channel,status,total_cents,confirmed_at,created_at").eq("store_id",shop).order("created_at",{ascending:false}).limit(20),
   scoped.from("customers").select("id",{head:true,count:"exact"}).eq("store_id",shop),
   mode==="catalog"?scoped.rpc("catalog_finance_summary",{shop,start_date:start,end_date:today}):scoped.rpc("sales_margin",{shop,period_days:30})
  ]);
  result.recent_orders=orders.error?null:orders.data;
  result.customer_count=customers.error?null:customers.count;
  result.finance=finance.error?null:{period:mode==="catalog"?start+" a "+today:"Últimos 30 dias",data:finance.data};
  result.sales_limit="Até 20 pedidos recentes, sem nomes, telefones, endereços ou dados de pagamento de clientes. Valores são centavos.";
 }
 return result;
}
