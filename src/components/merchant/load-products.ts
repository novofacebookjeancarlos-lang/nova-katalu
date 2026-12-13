import type { SupabaseClient } from "@supabase/supabase-js";
import type { MerchantProduct } from "./types";
export async function loadMerchantProducts(db: SupabaseClient, shop: string) {
  const products: MerchantProduct[]=[];
  const size=500;
  for(let offset=0;;offset+=size){
    const {data,error}=await db.from("products").select("id,category_id,name,description,price_cents,sale_price_cents,cost_cents,photos,visible,archived_at,sku,barcode,product_category_links(category_id),variants(id,label,stock,price_cents,bulk_regular_price_cents,photo,attributes,sku)").eq("store_id",shop).order("id").range(offset,offset+size-1);
    if(error)return {data:null,error};
    products.push(...(data??[]));
    if(!data||data.length<size)return {data:products,error:null};
  }
}
