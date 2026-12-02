import type {SupabaseClient} from "@supabase/supabase-js";

/** Only request aggregate commercial data when the current question calls for it. */
export function requestedMetrics(prompt:string){
 const text=prompt.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 return {
  finance:/\b(faturamento|faturei|faturou|vendas?|vendi|receitas?|financeir[oa]|despesas?|gastos?|lucro|saldo financeiro|contas? a pagar|contas? pagas?|vencid[ao]s?|pedidos?)\b/.test(text),
  customers:/\b(clientes?|compradores?)\b/.test(text),
  stock:/\b(estoque|estoques|esgotad[oa]s?|acabando|reposicao|repor)\b/.test(text)
 };
}
export function localMonth(now=new Date()){
 const date=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
 const read=(key:string)=>date.find(p=>p.type===key)?.value;
 const month=read("year")+"-"+read("month");
 return {start:month+"-01",end:month+"-"+read("day")};
}
export async function merchantMetrics(db:SupabaseClient,shop:string,prompt:string,now=new Date()){
 const wanted=requestedMetrics(prompt);
 const result:Record<string,unknown>={};
 // Use the signed-in merchant's client and existing RLS / finance RPCs, never an unrestricted query.
 const tasks:Promise<void>[]=[];
 if(wanted.finance)tasks.push((async()=>{
  const month=localMonth(now);
  const [week,last30,last90,finance,pending]=await Promise.all([
   db.rpc("sales_summary",{shop,period_days:7}),
   db.rpc("sales_summary",{shop,period_days:30}),
   db.rpc("sales_summary",{shop,period_days:90}),
   db.rpc("catalog_finance_summary",{shop,start_date:month.start,end_date:month.end}),
   db.from("orders").select("id",{count:"exact",head:true}).eq("store_id",shop).eq("channel","whatsapp").eq("status","requested").is("confirmed_at",null)
  ]);
  result.finance={
   rolling_sales_days_7:week.error?null:week.data,
   rolling_sales_days_30:last30.error?null:last30.data,
   rolling_sales_days_90:last90.error?null:last90.data,
   catalog_month_to_date:{...month,summary:finance.error?null:finance.data},
   catalog_pending_orders:pending.error?null:pending.count
  };
 })());
 if(wanted.customers)tasks.push((async()=>{
  const {count,error}=await db.from("customers").select("id",{count:"exact",head:true}).eq("store_id",shop);
  result.customers={count:error?null:count};
 })());
 if(wanted.stock)tasks.push((async()=>{
  const [empty,low]=await Promise.all([
   db.from("variants").select("id",{count:"exact",head:true}).eq("store_id",shop).eq("stock",0),
   db.from("variants").select("label,stock,products!inner(name,visible)",{count:"exact"}).eq("store_id",shop).eq("products.store_id",shop).lte("stock",5).order("stock").limit(30)
  ]);
  result.stock={out_of_stock_variants:empty.error?null:empty.count,low_stock_threshold:5,low_stock_variant_count:low.error?null:low.count,low_stock_sample:low.error?null:low.data,sample_limit:30};
 })());
 await Promise.all(tasks);
 return result;
}
