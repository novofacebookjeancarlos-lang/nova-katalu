-- FELIPE/ADAO/EVA review-only. One canonical visibility operation; no
-- new product, variant or stock creator. Apply ONLY in disposable PG17.
BEGIN;
SET LOCAL lock_timeout='5s';

-- Keep order settlement/stock operations alive even after subscription expiry.
-- A pure inventory update or hiding a product never increases paid usage.
CREATE OR REPLACE FUNCTION personalized_private.check_catalog_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE shop uuid;item uuid;enforce boolean:=tg_op<>'DELETE';
BEGIN
 shop:=CASE WHEN tg_op='DELETE' THEN old.store_id ELSE new.store_id END;
 item:=CASE WHEN tg_table_name='products'
   THEN CASE WHEN tg_op='DELETE' THEN old.id ELSE new.id END
   ELSE CASE WHEN tg_op='DELETE' THEN old.product_id ELSE new.product_id END END;
 IF tg_op='UPDATE' AND tg_table_name='products' THEN
  IF new.visible=false AND
   (to_jsonb(new)-'visible'-'updated_at')=
   (to_jsonb(old)-'visible'-'updated_at')
  THEN enforce:=false;END IF;
 ELSIF tg_op='UPDATE' AND tg_table_name='variants' THEN
  IF (to_jsonb(new)-'stock'-'safety_stock'-'updated_at')=
     (to_jsonb(old)-'stock'-'safety_stock'-'updated_at')
  THEN enforce:=false;END IF;
 END IF;
 PERFORM personalized_private.refresh_catalog_usage(shop,item,enforce);
 RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION personalized_private.check_catalog_write()
 FROM PUBLIC,anon,authenticated,service_role;

-- This is the ONLY merchant publication writer; catalog creation remains
-- save_catalog_product_cost -> save_catalog_product and its transactional usage.
CREATE FUNCTION public.commercial_set_product_visibility(
 shop uuid,actor uuid,product_ids uuid[],make_visible boolean
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE available jsonb;affected integer;
BEGIN
 IF shop IS NULL OR actor IS NULL OR auth.uid() IS DISTINCT FROM actor
   OR NOT commercial_private.owner_verified(shop,actor)
   OR make_visible IS NULL OR product_ids IS NULL
   OR cardinality(product_ids) NOT BETWEEN 1 AND 100
   OR EXISTS(SELECT 1 FROM unnest(product_ids) AS x(id) WHERE x.id IS NULL)
   OR (SELECT count(DISTINCT x.id) FROM unnest(product_ids) AS x(id))<>cardinality(product_ids)
 THEN RAISE EXCEPTION 'COMMERCIAL_VISIBILITY_INVALID' USING errcode='42501';END IF;
 PERFORM personalized_private.lock_shop(shop);
 PERFORM 1 FROM public.stores WHERE id=shop FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_VISIBILITY_STORE_MISSING' USING errcode='42501';END IF;
 IF make_visible THEN
  available:=public.commercial_operational_access(shop,'catalog.publish');
  IF (available->>'allowed')::boolean IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'COMMERCIAL_PUBLICATION_DENIED' USING errcode='42501';END IF;
 END IF;
 IF (SELECT count(*) FROM public.products WHERE store_id=shop AND id=ANY(product_ids))
   <>cardinality(product_ids)
 THEN RAISE EXCEPTION 'COMMERCIAL_VISIBILITY_TENANT_MISMATCH' USING errcode='42501';END IF;
 UPDATE public.products SET visible=make_visible
  WHERE store_id=shop AND id=ANY(product_ids);
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected<>cardinality(product_ids)
 THEN RAISE EXCEPTION 'COMMERCIAL_VISIBILITY_CONFLICT' USING errcode='40001';END IF;
 RETURN affected;
END $fn$;
REVOKE ALL ON FUNCTION public.commercial_set_product_visibility(uuid,uuid,uuid[],boolean)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.commercial_set_product_visibility(uuid,uuid,uuid[],boolean)
 TO authenticated;

-- The surviving merchant writers are SECURITY DEFINER and only the stock
-- RPC may update on-hand stock. Merchant direct table DML is retired.
REVOKE INSERT,UPDATE,DELETE ON public.products,public.variants
 FROM PUBLIC,anon,authenticated;
COMMIT;
