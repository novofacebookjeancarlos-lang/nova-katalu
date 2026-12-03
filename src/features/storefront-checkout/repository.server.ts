import type { SupabaseClient } from "@supabase/supabase-js";
import { saoPauloDate } from "../platform-subscription/access-status.ts";
import { canonicalBasket, type BasketLine } from "./contracts.ts";

export type ResolvedBasketLine = {
  variant: string; product: string; name: string; label: string;
  quantity: number; price_cents: number; cost_cents: number | null;
  width_cm: number | null; height_cm: number | null;
  length_cm: number | null; weight_kg: number | null;
};
export type ResolvedBasket = {
  storeId: string; slug: string; originCep: string | null; allowPickup: boolean;
  maxInstallments?: number;
  lines: ResolvedBasketLine[]; canonical: BasketLine[]; productTotalCents: number;
};

export async function resolveStorefrontBasket(
  db: SupabaseClient, slug: string, items: BasketLine[],
): Promise<ResolvedBasket> {
  const canonical = canonicalBasket(items);
  const { data: store, error: storeError } = await db.from("stores")
    .select("id,slug,published,sales_mode,suspended_at").eq("slug",slug).maybeSingle();
  if (storeError || !store || store.sales_mode!=="storefront" ||
      !store.published || store.suspended_at)
    throw new Error("Loja virtual indisponível.");

  const [sub,mode,runtime]=await Promise.all([
    db.from("subscriptions").select("status,paid_until,provider_environment").eq("store_id",store.id).eq("kind","plan").maybeSingle(),
    db.from("platform_billing_environment").select("environment").eq("singleton",true).single(),
    db.from("storefront_checkout_runtime").select("enabled,environment").eq("singleton",true).single(),
  ]);
  if (sub.error || mode.error || runtime.error || !sub.data ||
      sub.data.status!=="active" || !sub.data.paid_until ||
      sub.data.paid_until < saoPauloDate() ||
      sub.data.provider_environment!==mode.data?.environment || !runtime.data?.enabled ||
      runtime.data.environment !== (process.env.MP_MODE ?? "sandbox"))
    throw new Error("Checkout indisponível nesta loja.");

  const variantIds=canonical.map(item=>item.variant_id);
  const { data: variants,error: variantError }=await db.from("variants")
    .select("id,product_id,label,price_cents,stock")
    .eq("store_id",store.id).in("id",variantIds);
  if (variantError || !variants || variants.length!==canonical.length)
    throw new Error("Carrinho contém produto indisponível.");

  const productIds=[...new Set(variants.map(variant=>variant.product_id))];
  const [productRes,specsRes]=await Promise.all([
    db.from("products").select("id,name,price_cents,sale_price_cents,cost_cents,visible")
      .eq("store_id",store.id).in("id",productIds),
    db.from("storefront_shipping_products").select("product_id,width_cm,height_cm,length_cm,weight_kg")
      .eq("store_id",store.id).in("product_id",productIds),
  ]);
  if (productRes.error || specsRes.error || !productRes.data)
    throw new Error("Não foi possível conferir os itens da loja.");
  const products=new Map(productRes.data.map(product=>[product.id,product]));
  const specs=new Map((specsRes.data??[]).map(s=>[s.product_id,s]));
  const byVariant=new Map(variants.map(item=>[item.id,item]));
  let productTotalCents=0;
  const lines:ResolvedBasketLine[]=canonical.map(item=>{
    const variant=byVariant.get(item.variant_id);
    const product=variant && products.get(variant.product_id);
    if (!variant || !product || !product.visible || variant.stock<item.quantity)
      throw new Error("Produto ou estoque indisponível.");
    const price=variant.price_cents ?? product.sale_price_cents ?? product.price_cents;
    if (!Number.isSafeInteger(price) || price<0)
      throw new Error("Preço de produto inválido.");
    productTotalCents+=price*item.quantity;
    const spec=specs.get(product.id);
    return {
      variant:variant.id,product:product.id,name:product.name,label:variant.label,
      quantity:item.quantity,price_cents:price,cost_cents:product.cost_cents,
      width_cm:spec?.width_cm==null?null:Number(spec.width_cm),
      height_cm:spec?.height_cm==null?null:Number(spec.height_cm),
      length_cm:spec?.length_cm==null?null:Number(spec.length_cm),
      weight_kg:spec?.weight_kg==null?null:Number(spec.weight_kg),
    };
  });
  if (!Number.isSafeInteger(productTotalCents) || productTotalCents<1 ||
      productTotalCents>2147483647) throw new Error("Carrinho acima do limite aceito.");

  const settings=store.published?.settings ?? {};
  const originCep=typeof settings.originPostalCode==="string" && /^\d{8}$/.test(settings.originPostalCode)
    ? settings.originPostalCode : null;
  return {
    storeId:store.id,slug:store.slug,canonical,lines,productTotalCents,originCep,
    allowPickup:settings.allowPickup===true,
    maxInstallments:Number.isInteger(settings.installments) && settings.installments>=1 && settings.installments<=24
      ? settings.installments : undefined,
  };
}
