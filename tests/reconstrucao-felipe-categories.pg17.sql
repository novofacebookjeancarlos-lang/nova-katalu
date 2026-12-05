-- Real PG17: every merchant category write uses a store lock and Adão
-- rights, except safe deletion after paid capacity is revoked.
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',false);
SELECT set_config('request.jwt.claim.role','authenticated',false);

DO $category$
DECLARE shop uuid; one uuid; grant_id uuid; product_ref uuid; variant_ref uuid;
 actor uuid:='10000000-0000-4000-8000-000000000004';
 admin uuid:='10000000-0000-4000-8000-000000000003';
BEGIN
 SELECT id INTO shop FROM public.stores WHERE slug='nova-rebuild';
 IF has_table_privilege('authenticated','public.categories','INSERT')
  OR has_table_privilege('authenticated','public.categories','UPDATE')
  OR has_table_privilege('authenticated','public.categories','DELETE')
 THEN RAISE EXCEPTION 'CATEGORY_DIRECT_DML_STILL_OPEN';END IF;
 one:=public.commercial_category_mutation(shop,'new',NULL,'Revisão temporária');
 IF one IS NULL OR (SELECT name FROM public.categories WHERE id=one)<>'Revisão temporária'
 THEN RAISE EXCEPTION 'CATEGORY_CANONICAL_CREATE_FAILED';END IF;
 IF public.commercial_category_mutation(shop,'edit',one,'Revisão corrigida') IS DISTINCT FROM one
 THEN RAISE EXCEPTION 'CATEGORY_CANONICAL_EDIT_FAILED';END IF;
 BEGIN
  PERFORM public.commercial_category_mutation(
    '20000000-0000-4000-8000-000000000002','edit',one,'Cross tenant');
  RAISE EXCEPTION 'CATEGORY_CROSS_TENANT_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 SELECT id INTO grant_id FROM commercial_private.grants
 WHERE store_id=shop AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1;
 IF grant_id IS NULL OR NOT public.commercial_control_revoke_grant(
   admin,shop,grant_id,'isolated downgrade restriction regression')
 THEN RAISE EXCEPTION 'CATEGORY_DOWNGRADE_FIXTURE_FAILED'; END IF;
 IF (public.commercial_operational_access(shop,'catalog.category.write')->>'allowed')::boolean
 THEN RAISE EXCEPTION 'CATEGORY_REVOKED_RIGHT_UNEXPECTEDLY_ALLOWED';END IF;
 IF public.commercial_category_mutation(shop,'delete',one,NULL) IS DISTINCT FROM one
 THEN RAISE EXCEPTION 'CATEGORY_DELETE_AFTER_DOWNGRADE_FAILED';END IF;
 BEGIN
  PERFORM public.commercial_category_mutation(shop,'new',NULL,'Novo sem direito');
  RAISE EXCEPTION 'CATEGORY_UNPAID_CREATION_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF EXISTS(SELECT 1 FROM public.categories WHERE id=one)
 THEN RAISE EXCEPTION 'CATEGORY_DOWNGRADE_DELETE_PERSISTED';END IF;

 -- A paid limit reduction or cancellation never blocks hiding existing goods;
 -- showing them again still follows Adão publicAllowed.
 SELECT id INTO product_ref FROM public.products WHERE store_id=shop ORDER BY id LIMIT 1;
 IF public.commercial_set_product_visibility(shop,actor,ARRAY[product_ref],false)<>1
 THEN RAISE EXCEPTION 'FELIPE_DOWNGRADE_HIDE_BLOCKED';END IF;
 IF (SELECT visible FROM public.products WHERE id=product_ref)
 THEN RAISE EXCEPTION 'FELIPE_DOWNGRADE_HIDING_NOT_COMMITTED';END IF;
 BEGIN
  PERFORM public.commercial_set_product_visibility(shop,actor,ARRAY[product_ref],true);
  RAISE EXCEPTION 'FELIPE_DOWNGRADE_PUBLICATION_BYPASS';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF has_table_privilege('authenticated','public.products','UPDATE')
  OR has_table_privilege('authenticated','public.variants','UPDATE')
 THEN RAISE EXCEPTION 'FELIPE_DIRECT_CATALOG_DML_OPEN';END IF;

 -- The MP webhook must still process sales started before cancellation.
 -- Stock-only updates via the ONE shared movement writer are not a paid
 -- metadata edit and cannot be blocked by an expired commercial right.
 SELECT id INTO variant_ref FROM public.variants
 WHERE store_id=shop AND product_id=product_ref ORDER BY id LIMIT 1;
 IF public.commerce_apply_stock_operation(shop,'online',
   'felipe:post-contract-stock:'||variant_ref::text,'adjust',
   jsonb_build_array(jsonb_build_object('variant_id',variant_ref,'quantity',1)))<>'applied'
 THEN RAISE EXCEPTION 'FELIPE_PAID_EVENT_STOCK_BLOCKED_AFTER_EXPIRY';END IF;
END $category$;
