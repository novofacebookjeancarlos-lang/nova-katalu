-- Real PG17: every merchant category write uses a store lock and Adão
-- rights, except safe deletion after paid capacity is revoked.
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',false);
SELECT set_config('request.jwt.claim.role','authenticated',false);

DO $category$
DECLARE shop uuid; one uuid; grant_id uuid; admin uuid:='10000000-0000-4000-8000-000000000003';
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
END $category$;
