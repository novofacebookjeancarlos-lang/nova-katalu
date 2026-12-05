-- FELIPE + ADÃO: disposable PostgreSQL 17 after Adão's complete canonical
-- commercial and Roberto's fenced-payment test. No production credentials.
-- All entitlement for this operational test is an explicit audited and
-- time-bounded courtesy granted by the canonical Control authority.
-- This is NOT a synthetic paid charge or an Asaas/MP payment.
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',false);
SELECT set_config('request.jwt.claim.role','authenticated',false);

DO $test$
DECLARE
 shop uuid; quote uuid; grant_id uuid;
 right_json jsonb; result boolean; n integer;
 product jsonb:=jsonb_build_array(jsonb_build_object(
   'name','Camiseta de teste','description','Importação real pelo escritor canônico',
   'category','CSV', 'price_cents', 1990, 'photos','[]'::jsonb,
   'variants',jsonb_build_array(jsonb_build_object('label','Única','stock',1,'price_cents',1590)),
   'visible',true));
 bad jsonb;
BEGIN
 SELECT id INTO shop FROM public.stores WHERE slug='nova-rebuild';
 SELECT id INTO quote FROM commercial_private.quotes WHERE store_id=shop ORDER BY created_at LIMIT 1;
 IF shop IS NULL OR quote IS NULL THEN RAISE EXCEPTION 'FELIPE_FIXTURE_MISSING';END IF;
 IF (public.commercial_operational_access(shop,'catalog.import')->>'allowed')::boolean
 THEN RAISE EXCEPTION 'FELIPE_UNPAID_ACCESS_ALLOWED'; END IF;
 grant_id:=public.commercial_control_grant(
   '10000000-0000-4000-8000-000000000003',shop,quote,'courtesy',
   (now() AT TIME ZONE 'America/Sao_Paulo')::date,
   (now() AT TIME ZONE 'America/Sao_Paulo')::date+2,
   'isolated explicit audit grant for operational PG17 regression');
 right_json:=public.commercial_operational_access(shop,'catalog.import');
 IF (right_json->>'allowed')::boolean IS DISTINCT FROM true
   OR right_json->'limits'->>'maxProducts'<>'200'
   OR right_json->'limits'->>'maxPhotosPerProduct'<>'10'
   OR right_json->'limits' ? 'maxCategories'
   OR right_json->'limits' ? 'maxVariantsPerProduct'
 THEN RAISE EXCEPTION 'FELIPE_CANONICAL_CAPS_MISMATCH: %',right_json;END IF;
 IF (public.commercial_operational_access(shop,'storefront.checkout')->>'allowed')::boolean
 THEN RAISE EXCEPTION 'FELIPE_CATALOG_ESCALATED_TO_CHECKOUT';END IF;
 BEGIN
   PERFORM public.commercial_operational_access(
    '20000000-0000-4000-8000-000000000002','catalog.import');
   RAISE EXCEPTION 'FELIPE_CROSS_TENANT_GRANTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 IF has_function_privilege('authenticated',
   'public.import_catalog_backup_with_category_images(uuid,text,text[],jsonb,jsonb)','EXECUTE')
   OR has_function_privilege('authenticated',
   'public.import_catalog_backup(uuid,text,text[],jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'FELIPE_LEGACY_IMPORT_STILL_CALLABLE';END IF;

 result:=public.commercial_import_catalog_atomic(shop,repeat('1',64),
  ARRAY['CSV'],'[]'::jsonb,'[]'::jsonb);
 -- An empty batch MUST be rejected by technical validation.
 RAISE EXCEPTION 'FELIPE_EMPTY_IMPORT_ACCEPTED';
 EXCEPTION WHEN SQLSTATE '22023' THEN
   -- This handler covers only the empty-import branch; the grant and
   -- authorization checks above are independently checked below.
   NULL;
END $test$;

-- The canonical test grant was created before the intentional error above.
-- In PL/pgSQL, an EXCEPTION rolls back *all* writes made in the block.
-- Recreate it outside any exception-catching subtransaction.
DO $setup$
DECLARE shop uuid; quote uuid; right_json jsonb; result boolean;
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
 right_json:=public.commercial_operational_access(shop,'catalog.import');
 IF right_json->>'allowed'<>'true' OR right_json->'limits'->>'maxProducts'<>'200'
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
  ARRAY['CSV'],(SELECT jsonb_agg(jsonb_build_object('name','Lote B '||i,
   'category','CSV','description','SKU','price_cents',1900,'photos','[]'::jsonb,
   'variants',jsonb_build_array(jsonb_build_object('label','Única','stock',1))))
   FROM generate_series(1,98) i),'[]'::jsonb)
 THEN RAISE EXCEPTION 'FELIPE_FILL_B_NOT_APPLIED';END IF;
 IF (SELECT count(*) FROM public.products WHERE store_id=shop)<>199
 THEN RAISE EXCEPTION 'FELIPE_LAST_SLOT_SETUP_WRONG';END IF;
END $setup$;
