-- Verify that the account ceiling applies to *every* existing active
-- entitlement source, including paid, courtesy, trial and lifetime.
DO $global_cap$
DECLARE bad integer;
BEGIN
 IF NOT exists (select 1 from pg_proc where oid='commercial_private.rights(uuid)'::regprocedure
 AND position('products_count:=1000;' in pg_get_functiondef(oid))>0
 AND position('photos_count:=6;' in pg_get_functiondef(oid))>0)
 THEN RAISE EXCEPTION 'GLOBAL_QUOTA_CANONICAL_MISSING'; END IF;
 SELECT count(*) INTO bad
 FROM public.stores s CROSS JOIN LATERAL commercial_private.rights(s.id) r
 WHERE coalesce((r->>'allowed')::boolean,false)
   AND r->'limits' IS DISTINCT FROM jsonb_build_object('products',1000,'photos_per_product',6);
 IF bad>0 THEN RAISE EXCEPTION 'GLOBAL_QUOTA_INCONSISTENT (% stores)',bad; END IF;
 IF position('p_count>1000' in pg_get_functiondef('public.google_feed_source(uuid)'::regprocedure))=0
 THEN RAISE EXCEPTION 'GLOBAL_QUOTA_FEED_OLD_LIMIT'; END IF;
 RAISE NOTICE 'PASS global 1000 products per account and six unique photos per product';
END $global_cap$;
