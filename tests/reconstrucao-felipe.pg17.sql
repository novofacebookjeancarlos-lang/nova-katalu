-- FELIPE + ADÃO: disposable PostgreSQL 17 after Adão's complete canonical
-- commercial and Roberto's fenced-payment test. No production credentials.
-- All entitlement for this operational test is an explicit audited and
-- time-bounded courtesy granted by the canonical Control authority.
-- This is NOT a synthetic paid charge or an Asaas/MP payment.
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',false);
SELECT set_config('request.jwt.claim.role','authenticated',false);

DO $setup$
DECLARE shop uuid; quote uuid; right_json jsonb; result boolean; expected_products int;
 product jsonb:=jsonb_build_array(jsonb_build_object(
   'name','Camiseta de teste','description','CSV / ZIP',
   'category','CSV','price_cents',1990,'photos','[]'::jsonb,
   'variants',jsonb_build_array(jsonb_build_object('label','Única','stock',1,'price_cents',1590)),
   'visible',true));
BEGIN
 SELECT id INTO shop FROM public.stores WHERE slug='nova-rebuild';
 SELECT id INTO quote FROM commercial_private.quotes WHERE store_id=shop ORDER BY created_at LIMIT 1;
 PERFORM public.commercial_control_grant(
   '10000000-0000-4000-8000-000000000003',shop,quote,'courtesy',
   (now() AT TIME ZONE 'America/Sao_Paulo')::date,
   (now() AT TIME ZONE 'America/Sao_Paulo')::date+2,
   'isolated explicit audit grant for Felipe operational writer');
 SELECT product_units+100 INTO STRICT expected_products FROM commercial_private.offer_definitions WHERE code='plan.catalog.base';
 right_json:=public.commercial_operational_access(shop,'catalog.import');
 IF right_json->>'allowed'<>'true' OR (right_json->'limits'->>'maxProducts')::int<>expected_products
  OR right_json->'limits'->>'maxPhotosPerProduct'<>'10'
  OR right_json->'limits' ? 'maxCategories'
  OR right_json->'limits' ? 'maxVariantsPerProduct'
 THEN RAISE EXCEPTION 'FELIPE_CAPS_NOT_CANONICAL: %',right_json;END IF;
 IF (public.commercial_operational_access(shop,'storefront.checkout')->>'allowed')::boolean
 THEN RAISE EXCEPTION 'FELIPE_MODE_LEAK'; END IF;
 BEGIN
   PERFORM public.commercial_operational_access('20000000-0000-4000-8000-000000000002','catalog.import');
   RAISE EXCEPTION 'FELIPE_CROSS_TENANT_GRANTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF has_function_privilege('authenticated',
   'public.import_catalog_backup(uuid,text,text[],jsonb)','EXECUTE')
   OR has_function_privilege('authenticated',
   'public.import_catalog_backup_with_category_images(uuid,text,text[],jsonb,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'FELIPE_LEGACY_IMPORT_NOT_REVOKED';END IF;

 IF NOT public.commercial_import_catalog_atomic(shop,repeat('1',64),
   ARRAY['CSV'],product,'[]'::jsonb)
 THEN RAISE EXCEPTION 'FELIPE_NEW_IMPORT_NOT_APPLIED';END IF;
 IF public.commercial_import_catalog_atomic(shop,repeat('1',64),
   ARRAY['CSV'],product,'[]'::jsonb)
 THEN RAISE EXCEPTION 'FELIPE_SAME_DIGEST_DUPLICATED';END IF;
 -- Same arbitrary file digest with different *contents* is NOT a valid retry.
 -- Reject before writes, never silently claim that the new payload existed.
 BEGIN
  PERFORM public.commercial_import_catalog_atomic(shop,repeat('1',64),
    ARRAY['CSV'],jsonb_build_array(jsonb_build_object('name','Outro item',
     'category','CSV','description','não é o arquivo já gravado',
     'price_cents',1990,'photos','[]'::jsonb,'variants',
      jsonb_build_array(jsonb_build_object('label','Única','stock',1)))),
     '[]'::jsonb);
  RAISE EXCEPTION 'FELIPE_IMPORT_RECEIPT_SPOOF_ACCEPTED';
 EXCEPTION WHEN unique_violation THEN NULL;END;
 IF (SELECT count(*) FROM public.catalog_imports WHERE store_id=shop)<>1
  OR (SELECT count(*) FROM public.products WHERE store_id=shop)<>1
  OR (SELECT count(*) FROM public.variants WHERE store_id=shop)<>1
 THEN RAISE EXCEPTION 'FELIPE_IMPORT_WRITER_NOT_ATOMIC';END IF;

 -- Invalid second row rolls back first row, receipt, categories and stock.
 BEGIN
  PERFORM public.commercial_import_catalog_atomic(shop,repeat('2',64),
    ARRAY['INVALID-A'],
    product||jsonb_build_array(jsonb_build_object('name','Invalid',
      'category','INVALID-A','description','invalid','price_cents',-1,
      'photos','[]'::jsonb,'variants',jsonb_build_array(
        jsonb_build_object('label','Default','stock',1)))),
    '[]'::jsonb);
  RAISE EXCEPTION 'FELIPE_INVALID_IMPORT_ACCEPTED';
 EXCEPTION WHEN OTHERS THEN
   IF SQLERRM='FELIPE_INVALID_IMPORT_ACCEPTED' THEN RAISE;END IF;
 END;
 IF (SELECT count(*) FROM public.catalog_imports WHERE store_id=shop)<>1
  OR EXISTS(SELECT 1 FROM public.categories WHERE store_id=shop AND name='INVALID-A')
  OR (SELECT count(*) FROM public.products WHERE store_id=shop)<>1
 THEN RAISE EXCEPTION 'FELIPE_IMPORT_PARTIAL_ROLLBACK';END IF;

 BEGIN
  PERFORM public.commercial_import_catalog_atomic(shop,repeat('3',64),
    ARRAY['TECH'],jsonb_build_array(jsonb_build_object('name','Too many variants',
    'category','TECH','price_cents',100,'photos','[]'::jsonb,
    'variants',(SELECT jsonb_agg(jsonb_build_object('label','Variant'))
      FROM generate_series(1,201)))), '[]'::jsonb);
  RAISE EXCEPTION 'FELIPE_TECH_VARIANT_BOUND_IGNORED';
 EXCEPTION WHEN SQLSTATE '22023' THEN NULL;END;
 IF (SELECT count(*) FROM public.products WHERE store_id=shop)<>1
 THEN RAISE EXCEPTION 'FELIPE_TECH_FAILED_WITH_SIDE_EFFECT';END IF;

 -- Fill to one available product slot, through the SAME canonical import RPC.
 -- This makes the concurrent test a true last-slot sale of two independent
 -- digests, not synthetic writes to entitlement or usage tables.
 IF NOT public.commercial_import_catalog_atomic(shop,repeat('4',64),
  ARRAY['CSV'],(SELECT jsonb_agg(jsonb_build_object('name','Lote A '||i,
   'category','CSV','description','SKU','price_cents',1900,'photos','[]'::jsonb,
   'variants',jsonb_build_array(jsonb_build_object('label','Única','stock',1))))
   FROM generate_series(1,100) i),'[]'::jsonb)
 THEN RAISE EXCEPTION 'FELIPE_FILL_A_NOT_APPLIED';END IF;
 IF NOT public.commercial_import_catalog_atomic(shop,repeat('5',64),
  ARRAY['CSV'],jsonb_build_array(jsonb_build_object('name','Lote B 1',
   'category','CSV','description','SKU','price_cents',1900,'photos','[]'::jsonb,
   'variants',jsonb_build_array(jsonb_build_object('label','Única','stock',1)))),
   '[]'::jsonb)
 THEN RAISE EXCEPTION 'FELIPE_FILL_B_NOT_APPLIED';END IF;
 -- The remaining records are *fixture data*, not synthetic entitlement or
 -- finance. Insert a set under the same transactional advisory tenant lock,
 -- and let the real M09 deferred usage triggers count every new product.
 -- This keeps the PG17 last-slot race realistic without spending minutes on
 -- extra HTTP-style product-writer loops already covered by the 100-item ZIP.
 WITH seeded AS(
   INSERT INTO public.products(id,store_id,name,description,price_cents,photos,visible)
   SELECT gen_random_uuid(),shop,'Mercadoria de fixture '||i,
    'Dados de base para disputa do último produto',100,ARRAY[]::text[],true
   FROM generate_series(1,expected_products-103) i RETURNING id,store_id
 )
 INSERT INTO public.variants(id,store_id,product_id,label,stock)
 SELECT gen_random_uuid(),store_id,id,'Padrão',0 FROM seeded;
 IF (SELECT count(*) FROM public.products WHERE store_id=shop)<>expected_products-1
 THEN RAISE EXCEPTION 'FELIPE_LAST_SLOT_SETUP_WRONG';END IF;
END $setup$;
