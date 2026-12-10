-- Atomic merchant bulk edits. Use the same tenant lock and entitlement as the existing product writer.
CREATE OR REPLACE FUNCTION public.merchant_bulk_edit_products(shop uuid, product_ids uuid[], operation text, amount numeric DEFAULT NULL, measures jsonb DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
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
 ELSIF operation IN ('promo_percent','promo_fixed','price_set','price_discount_percent','price_discount_fixed','price_increase_percent','price_increase_fixed') THEN
   IF measures IS NOT NULL OR amount IS NULL OR amount<=0 OR amount>21474836.47 OR round(amount,2)<>amount
      OR (operation LIKE '%percent' AND amount>100)
   THEN RAISE EXCEPTION 'BULK_AMOUNT_INVALID' USING errcode='22023'; END IF;
   IF operation IN ('promo_percent','promo_fixed') THEN
     -- Explicit SKU prices take precedence in the existing checkout. Never falsely advertise a promo on these SKUs.
     IF EXISTS(SELECT 1 FROM public.variants v WHERE v.store_id=shop AND v.product_id=ANY(product_ids) AND v.price_cents IS NOT NULL)
     THEN RAISE EXCEPTION 'BULK_VARIANT_PROMO_UNSUPPORTED' USING errcode='22023'; END IF;
     IF EXISTS(SELECT 1 FROM public.products p WHERE p.store_id=shop AND p.id=ANY(product_ids)
       AND (CASE WHEN operation='promo_percent' THEN round(p.price_cents*(100-amount)/100) ELSE p.price_cents-amount*100 END NOT BETWEEN 1 AND p.price_cents-1))
     THEN RAISE EXCEPTION 'BULK_PRICE_INVALID' USING errcode='22023'; END IF;
     UPDATE public.products p SET sale_price_cents=(CASE WHEN operation='promo_percent' THEN round(p.price_cents*(100-amount)/100) ELSE p.price_cents-amount*100 END)::integer
       WHERE p.store_id=shop AND p.id=ANY(product_ids);
     GET DIAGNOSTICS affected=ROW_COUNT;
   ELSE
     -- Change base prices and explicitly priced variants consistently; inherited variants remain inherited.
     IF EXISTS(SELECT 1 FROM (
       SELECT p.price_cents AS cents FROM public.products p WHERE p.store_id=shop AND p.id=ANY(product_ids)
       UNION ALL SELECT v.price_cents FROM public.variants v WHERE v.store_id=shop AND v.product_id=ANY(product_ids) AND v.price_cents IS NOT NULL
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
       WHEN 'price_set' THEN amount*100 WHEN 'price_discount_percent' THEN round(v.price_cents*(100-amount)/100)
       WHEN 'price_discount_fixed' THEN v.price_cents-amount*100 WHEN 'price_increase_percent' THEN round(v.price_cents*(100+amount)/100)
       WHEN 'price_increase_fixed' THEN v.price_cents+amount*100 END)::integer
       WHERE v.store_id=shop AND v.product_id=ANY(product_ids) AND v.price_cents IS NOT NULL;
   END IF;
 ELSE RAISE EXCEPTION 'BULK_OPERATION_INVALID' USING errcode='22023';
 END IF;
 IF affected<>cardinality(product_ids) THEN RAISE EXCEPTION 'BULK_SELECTION_CHANGED' USING errcode='40001';END IF;
 RETURN affected;
END $function$;
REVOKE ALL ON FUNCTION public.merchant_bulk_edit_products(uuid,uuid[],text,numeric,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.merchant_bulk_edit_products(uuid,uuid[],text,numeric,jsonb) TO authenticated;

-- Keep the existing canonical product writer and the shipping change in one transaction.
CREATE OR REPLACE FUNCTION public.save_catalog_product_with_shipping(shop uuid, product uuid, category uuid, product_name text, product_description text, product_price integer, photo_urls text[], options jsonb, product_sku text, product_barcode text, promotional_price integer, product_cost integer, measures jsonb DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $function$
BEGIN
 PERFORM public.save_catalog_product_cost(shop,product,category,product_name,product_description,product_price,photo_urls,options,product_sku,product_barcode,promotional_price,product_cost);
 IF measures IS NOT NULL THEN
  PERFORM public.merchant_bulk_edit_products(shop,ARRAY[product],'shipping',NULL,measures);
 END IF;
END $function$;
REVOKE ALL ON FUNCTION public.save_catalog_product_with_shipping(uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_catalog_product_with_shipping(uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,jsonb) TO authenticated;
