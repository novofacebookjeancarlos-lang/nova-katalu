-- Preserve the existing effective SKU price contract for every storefront and checkout.
ALTER TABLE public.variants ADD COLUMN bulk_regular_price_cents integer;
ALTER TABLE public.variants ADD CONSTRAINT variants_bulk_promo_check CHECK (
 bulk_regular_price_cents IS NULL OR (price_cents IS NOT NULL AND price_cents>=0 AND bulk_regular_price_cents>price_cents)
);
-- A price explicitly changed by another writer is no longer the old bulk promotion.
CREATE FUNCTION public.clear_stale_variant_bulk_promo() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $body$
BEGIN
 IF NEW.price_cents IS DISTINCT FROM OLD.price_cents
    AND NEW.bulk_regular_price_cents IS NOT DISTINCT FROM OLD.bulk_regular_price_cents
 THEN NEW.bulk_regular_price_cents:=NULL; END IF;
 RETURN NEW;
END $body$;
REVOKE ALL ON FUNCTION public.clear_stale_variant_bulk_promo() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER clear_stale_variant_bulk_promo BEFORE UPDATE OF price_cents ON public.variants
FOR EACH ROW EXECUTE FUNCTION public.clear_stale_variant_bulk_promo();
CREATE OR REPLACE FUNCTION public.merchant_bulk_edit_products(shop uuid, product_ids uuid[], operation text, amount numeric DEFAULT NULL::numeric, measures jsonb DEFAULT NULL::jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE actor uuid:=auth.uid(); affected integer; w numeric; h numeric; l numeric; kg numeric;
BEGIN
 IF actor IS NULL OR shop IS NULL OR NOT commercial_private.owner_verified(shop,actor)
    OR NOT public.owns_store(shop) OR product_ids IS NULL OR cardinality(product_ids) NOT BETWEEN 1 AND 10000
    OR EXISTS(SELECT 1 FROM unnest(product_ids) x(id) WHERE x.id IS NULL)
    OR (SELECT count(DISTINCT x.id) FROM unnest(product_ids) x(id))<>cardinality(product_ids)
 THEN RAISE EXCEPTION 'BULK_TENANT_DENIED' USING errcode='42501'; END IF;
 PERFORM personalized_private.lock_shop(shop);
 PERFORM 1 FROM public.stores s WHERE s.id=shop AND s.owner_id=actor AND s.suspended_at IS NULL FOR UPDATE;
 IF NOT FOUND OR NOT commercial_private.owner_verified(shop,actor) OR NOT public.owns_store(shop)
    OR public.commercial_operational_access(shop,'catalog.product.write')->>'allowed' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'BULK_ACCESS_DENIED' USING errcode='42501'; END IF;
 IF (SELECT count(*) FROM public.products p WHERE p.store_id=shop AND p.id=ANY(product_ids) AND p.archived_at IS NULL)<>cardinality(product_ids)
 THEN RAISE EXCEPTION 'BULK_SELECTION_CHANGED' USING errcode='42501'; END IF;
 IF operation='shipping' THEN
   IF jsonb_typeof(measures) IS DISTINCT FROM 'object' OR amount IS NOT NULL
      OR jsonb_typeof(measures->'width_cm') IS DISTINCT FROM 'number'
      OR jsonb_typeof(measures->'height_cm') IS DISTINCT FROM 'number'
      OR jsonb_typeof(measures->'length_cm') IS DISTINCT FROM 'number'
      OR jsonb_typeof(measures->'weight_kg') IS DISTINCT FROM 'number'
   THEN RAISE EXCEPTION 'BULK_DIMENSIONS_INVALID' USING errcode='22023'; END IF;
   w:=(measures->>'width_cm')::numeric;h:=(measures->>'height_cm')::numeric;
   l:=(measures->>'length_cm')::numeric;kg:=(measures->>'weight_kg')::numeric;
   IF w NOT BETWEEN 1 AND 1000 OR h NOT BETWEEN 1 AND 1000 OR l NOT BETWEEN 1 AND 1000
      OR kg NOT BETWEEN 0.001 AND 1000 OR round(w,2)<>w OR round(h,2)<>h OR round(l,2)<>l OR round(kg,3)<>kg
   THEN RAISE EXCEPTION 'BULK_DIMENSIONS_INVALID' USING errcode='22023'; END IF;
   INSERT INTO public.storefront_shipping_products(store_id,product_id,width_cm,height_cm,length_cm,weight_kg)
     SELECT shop,p.id,w,h,l,kg FROM public.products p WHERE p.store_id=shop AND p.id=ANY(product_ids)
   ON CONFLICT (store_id,product_id) DO UPDATE SET width_cm=EXCLUDED.width_cm,height_cm=EXCLUDED.height_cm,length_cm=EXCLUDED.length_cm,weight_kg=EXCLUDED.weight_kg;
   GET DIAGNOSTICS affected=ROW_COUNT;
 ELSIF operation='promo_clear' THEN
   IF amount IS NOT NULL OR measures IS NOT NULL THEN RAISE EXCEPTION 'BULK_INPUT_INVALID'; END IF;
   UPDATE public.products p SET sale_price_cents=NULL WHERE p.store_id=shop AND p.id=ANY(product_ids);
   GET DIAGNOSTICS affected=ROW_COUNT;
   UPDATE public.variants v SET price_cents=v.bulk_regular_price_cents,bulk_regular_price_cents=NULL
     WHERE v.store_id=shop AND v.product_id=ANY(product_ids) AND v.bulk_regular_price_cents IS NOT NULL;
 ELSIF operation IN ('promo_percent','promo_fixed','price_set','price_discount_percent','price_discount_fixed','price_increase_percent','price_increase_fixed') THEN
   IF measures IS NOT NULL OR amount IS NULL OR amount<=0 OR amount>21474836.47 OR round(amount,2)<>amount
      OR (operation LIKE '%percent' AND amount>100)
   THEN RAISE EXCEPTION 'BULK_AMOUNT_INVALID' USING errcode='22023'; END IF;
   IF operation IN ('promo_percent','promo_fixed') THEN
     -- Explicit SKU prices take precedence in checkout: keep price_cents effective
     -- and retain the regular SKU price so replacing/removing the promotion is reversible.
     IF EXISTS(SELECT 1 FROM (
       SELECT p.price_cents AS cents FROM public.products p WHERE p.store_id=shop AND p.id=ANY(product_ids)
       UNION ALL SELECT coalesce(v.bulk_regular_price_cents,v.price_cents) FROM public.variants v
       WHERE v.store_id=shop AND v.product_id=ANY(product_ids) AND v.price_cents IS NOT NULL
     ) x WHERE (CASE WHEN operation='promo_percent' THEN round(x.cents*(100-amount)/100) ELSE x.cents-amount*100 END NOT BETWEEN 1 AND x.cents-1))
     THEN RAISE EXCEPTION 'BULK_PRICE_INVALID' USING errcode='22023'; END IF;
     UPDATE public.products p SET sale_price_cents=(CASE WHEN operation='promo_percent' THEN round(p.price_cents*(100-amount)/100) ELSE p.price_cents-amount*100 END)::integer
       WHERE p.store_id=shop AND p.id=ANY(product_ids);
     GET DIAGNOSTICS affected=ROW_COUNT;
     UPDATE public.variants v SET price_cents=v.bulk_regular_price_cents,bulk_regular_price_cents=NULL
       WHERE v.store_id=shop AND v.product_id=ANY(product_ids) AND v.bulk_regular_price_cents IS NOT NULL;
     UPDATE public.variants v SET bulk_regular_price_cents=v.price_cents,price_cents=(CASE WHEN operation='promo_percent'
       THEN round(v.price_cents*(100-amount)/100) ELSE v.price_cents-amount*100 END)::integer
       WHERE v.store_id=shop AND v.product_id=ANY(product_ids) AND v.price_cents IS NOT NULL;
   ELSE
     -- Change base prices and explicitly priced variants consistently; inherited variants remain inherited.
     IF EXISTS(SELECT 1 FROM (
       SELECT p.price_cents AS cents FROM public.products p WHERE p.store_id=shop AND p.id=ANY(product_ids)
       UNION ALL SELECT coalesce(v.bulk_regular_price_cents,v.price_cents) FROM public.variants v WHERE v.store_id=shop AND v.product_id=ANY(product_ids) AND v.price_cents IS NOT NULL
     ) x WHERE (CASE operation
       WHEN 'price_set' THEN amount*100 WHEN 'price_discount_percent' THEN round(x.cents*(100-amount)/100)
       WHEN 'price_discount_fixed' THEN x.cents-amount*100 WHEN 'price_increase_percent' THEN round(x.cents*(100+amount)/100)
       WHEN 'price_increase_fixed' THEN x.cents+amount*100 END) NOT BETWEEN 1 AND 2147483647)
     THEN RAISE EXCEPTION 'BULK_PRICE_INVALID' USING errcode='22023'; END IF;
     UPDATE public.products p SET price_cents=(CASE operation
       WHEN 'price_set' THEN amount*100 WHEN 'price_discount_percent' THEN round(p.price_cents*(100-amount)/100)
       WHEN 'price_discount_fixed' THEN p.price_cents-amount*100 WHEN 'price_increase_percent' THEN round(p.price_cents*(100+amount)/100)
       WHEN 'price_increase_fixed' THEN p.price_cents+amount*100 END)::integer,sale_price_cents=NULL
       WHERE p.store_id=shop AND p.id=ANY(product_ids);
     GET DIAGNOSTICS affected=ROW_COUNT;
     UPDATE public.variants v SET price_cents=(CASE operation
       WHEN 'price_set' THEN amount*100 WHEN 'price_discount_percent' THEN round(coalesce(v.bulk_regular_price_cents,v.price_cents)*(100-amount)/100)
       WHEN 'price_discount_fixed' THEN coalesce(v.bulk_regular_price_cents,v.price_cents)-amount*100 WHEN 'price_increase_percent' THEN round(coalesce(v.bulk_regular_price_cents,v.price_cents)*(100+amount)/100)
       WHEN 'price_increase_fixed' THEN coalesce(v.bulk_regular_price_cents,v.price_cents)+amount*100 END)::integer,bulk_regular_price_cents=NULL
       WHERE v.store_id=shop AND v.product_id=ANY(product_ids) AND v.price_cents IS NOT NULL;
   END IF;
 ELSE RAISE EXCEPTION 'BULK_OPERATION_INVALID' USING errcode='22023';
 END IF;
 IF affected<>cardinality(product_ids) THEN RAISE EXCEPTION 'BULK_SELECTION_CHANGED' USING errcode='40001';END IF;
 RETURN affected;
END $function$;
-- Existing product and stock writer remains authoritative; preserve or end a prior
-- bulk SKU promotion consistently when the merchant changes the product promotion.
CREATE OR REPLACE FUNCTION public.save_catalog_product_with_shipping(shop uuid, product uuid, category uuid, product_name text, product_description text, product_price integer, photo_urls text[], options jsonb, product_sku text, product_barcode text, promotional_price integer, product_cost integer, measures jsonb DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $body$
DECLARE actor uuid:=auth.uid(); previous_sale integer; effective_options jsonb:=options;
BEGIN
 IF actor IS NULL OR NOT commercial_private.owner_verified(shop,actor) OR NOT public.owns_store(shop)
 THEN RAISE EXCEPTION 'OPERATION_TENANT_DENIED' USING errcode='42501'; END IF;
 PERFORM personalized_private.lock_shop(shop);
 SELECT p.sale_price_cents INTO previous_sale FROM public.products p WHERE p.store_id=shop AND p.id=product FOR UPDATE;
 IF FOUND AND previous_sale IS DISTINCT FROM promotional_price
  AND EXISTS(SELECT 1 FROM public.variants v WHERE v.store_id=shop AND v.product_id=product AND v.bulk_regular_price_cents IS NOT NULL)
 THEN
  IF jsonb_typeof(options) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'OPERATION_PRODUCT_INVALID'; END IF;
  SELECT jsonb_agg(CASE WHEN v.bulk_regular_price_cents IS NOT NULL AND e.item->>'price_cents'=v.price_cents::text
   THEN jsonb_set(e.item,'{price_cents}',to_jsonb(v.bulk_regular_price_cents)) ELSE e.item END ORDER BY e.ordinality)
  INTO effective_options FROM jsonb_array_elements(options) WITH ORDINALITY e(item,ordinality)
   LEFT JOIN public.variants v ON v.store_id=shop AND v.product_id=product AND v.id::text=e.item->>'id';
  PERFORM public.merchant_bulk_edit_products(shop,ARRAY[product],'promo_clear',NULL,NULL);
 END IF;
 PERFORM public.save_catalog_product_cost(shop,product,category,product_name,product_description,product_price,photo_urls,effective_options,product_sku,product_barcode,promotional_price,product_cost);
 IF measures IS NOT NULL THEN
  PERFORM public.merchant_bulk_edit_products(shop,ARRAY[product],'shipping',NULL,measures);
 END IF;
END $body$;
REVOKE ALL ON FUNCTION public.save_catalog_product_with_shipping(uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_catalog_product_with_shipping(uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,jsonb) TO authenticated;
