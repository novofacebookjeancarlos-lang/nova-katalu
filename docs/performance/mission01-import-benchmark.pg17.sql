-- Isolated PG17 only. Compares the actual authenticated import RPC, with
-- identical fixture batches and independent top-level rollback transactions. Never run on hosted DB.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL statement_timeout='0';
DO $setup$
DECLARE actor uuid; admin uuid:=gen_random_uuid(); account uuid:=gen_random_uuid(); shop uuid; base uuid; q jsonb; i int;
 today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 IF (SELECT id FROM eva_isolated.marker) IS DISTINCT FROM 'synthetic-only' THEN RAISE EXCEPTION 'ISOLATED_DATABASE_REQUIRED';END IF;
 UPDATE public.platform_billing_environment SET environment='sandbox' WHERE singleton;
 INSERT INTO billing_private.accounts(environment,account_id,wallet_id) VALUES('sandbox',account,gen_random_uuid());
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(admin,'mission01-write-admin@example.invalid',now());
 INSERT INTO public.platform_admins(user_id) VALUES(admin);
 SELECT current_offer_id INTO STRICT base FROM commercial_private.offer_availability WHERE service_code='plan.catalog.base';
 FOR i IN 1..2 LOOP
  actor:=gen_random_uuid();
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(actor,'mission01-write-'||i||'@example.invalid',now());
  shop:=public.commercial_ensure_minimal_store(actor,'mission01-write-fixture-'||i);
  q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1)));
  PERFORM public.commercial_accept_bundle(shop,actor,'sandbox',account::text,(q->>'quoteId')::uuid,gen_random_uuid(),q->>'quoteHash');
  PERFORM public.commercial_control_grant(admin,shop,(q->>'quoteId')::uuid,'courtesy',today,today+30,'mission01 synthetic media fixture');
 END LOOP;
END $setup$;

DO $cap$
DECLARE original text; changed text;
BEGIN
 original:=pg_get_functiondef('commercial_private.rights(uuid)'::regprocedure);
 changed:=replace(original,'products_count:=1000;',
  'products_count:=CASE WHEN store_row.slug=''mission01-write-fixture-1'' THEN 5000 ELSE 1000 END;');
 IF changed=original THEN RAISE EXCEPTION 'fixture quota anchor missing';END IF;
 EXECUTE changed;
END $cap$;
CREATE TEMP TABLE write_fixture AS SELECT id shop,owner_id actor,gen_random_uuid() AS session_id FROM public.stores WHERE slug='mission01-write-fixture-1';
INSERT INTO auth.sessions(id,user_id) SELECT session_id,actor FROM write_fixture;
GRANT SELECT ON write_fixture TO authenticated,service_role;
UPDATE public.stores s SET published=jsonb_build_object('layoutId','classico','name','Synthetic write benchmark') FROM write_fixture f WHERE s.id=f.shop;
CREATE TEMP TABLE write_batches AS
SELECT (i-1)/100+1 batch,shop,jsonb_agg(jsonb_build_object(
 'name','Mission 01 product '||i,'category','Fixture','description','Synthetic only',
 'price_cents',1000,'photos',jsonb_build_array('https://img.kataluu.com.br/vitrina-media/'||shop||'/product/'||md5('gallery'||i)::uuid||'.webp'),
 'variants',jsonb_build_array(jsonb_build_object('label','Padrão','stock',0,'sku','BENCH-'||i,
 'photo','https://img.kataluu.com.br/vitrina-media/'||shop||'/product/'||md5('variant'||i)::uuid||'.webp')),
 'visible',true) ORDER BY i) payload
FROM write_fixture CROSS JOIN generate_series(1,5000) i GROUP BY (i-1)/100+1,shop;
CREATE TEMP TABLE write_samples(mode text,batch int,elapsed_ms numeric,buffers bigint,wal_bytes numeric,index_bytes bigint,plan jsonb);
GRANT SELECT ON write_batches TO authenticated;
GRANT INSERT ON write_samples TO authenticated;
SELECT set_config('request.jwt.claim.sub',actor::text,true),set_config('request.jwt.claim.role','authenticated',true) FROM write_fixture;
CREATE PROCEDURE pg_temp.run_import(mode_name text)
LANGUAGE plpgsql AS $p$
DECLARE b record; plan jsonb; marker int;
BEGIN
 IF current_user<>'authenticated' THEN RAISE EXCEPTION 'authenticated import role required';END IF;
 FOR b IN SELECT * FROM write_batches ORDER BY batch LOOP
  EXECUTE 'EXPLAIN (ANALYZE,BUFFERS,WAL,FORMAT JSON) SELECT public.commercial_import_catalog_atomic($1,$2,$3,$4,$5)'
  INTO plan USING b.shop,encode(sha256(convert_to('mission01-write-'||b.batch,'UTF8')),'hex'),
   ARRAY['Fixture']::text[],b.payload,'[]'::jsonb;
  INSERT INTO write_samples VALUES(mode_name,b.batch,(plan->0->>'Execution Time')::numeric,
   coalesce((plan#>>'{0,Plan,Shared Hit Blocks}')::bigint,0)+coalesce((plan#>>'{0,Plan,Shared Read Blocks}')::bigint,0),
   coalesce((plan#>>'{0,Plan,WAL Bytes}')::numeric,0),
   (SELECT coalesce(sum(pg_relation_size(c.oid)),0) FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='public' AND c.relname LIKE 'media_lookup_%_idx'),plan);
 END LOOP;
END $p$;
CREATE PROCEDURE pg_temp.assert_import()
LANGUAGE plpgsql AS $p$
DECLARE shop uuid; foreign_shop uuid; expected integer;
BEGIN
 SELECT f.shop INTO shop FROM write_fixture f;
 SELECT id INTO foreign_shop FROM public.stores WHERE slug='mission01-write-fixture-2';
 IF (SELECT count(*) FROM public.products p WHERE p.store_id=shop)<>5000
 OR (SELECT count(*) FROM public.variants v WHERE v.store_id=shop)<>5000
 OR (SELECT product_count FROM public.personalized_usage_counters WHERE store_id=shop)<>5000
 OR EXISTS(SELECT 1 FROM public.products WHERE store_id=foreign_shop)
 THEN RAISE EXCEPTION 'import integrity';END IF;
END $p$;
CREATE VIEW pg_temp.write_summary AS
SELECT 'IMPORT_BENCH' marker,mode,n products,round(sum(elapsed_ms),3) total_ms,
 round(sum(elapsed_ms)/n,3) ms_per_product,sum(buffers) buffers,sum(wal_bytes) wal_bytes,
 max(index_bytes) FILTER(WHERE batch=n/100) index_bytes
FROM write_samples CROSS JOIN (VALUES(100),(500),(1000),(5000)) sizes(n)
WHERE batch<=n/100 GROUP BY mode,n ORDER BY n;
-- Measure actual SQL mutation overhead separately from the import RPC; these
-- DMLs are fixture-only and do not grant any direct application permissions.
CREATE PROCEDURE pg_temp.mutations(mode_name text)
LANGUAGE plpgsql AS $p$
DECLARE op record; plan jsonb; shop uuid; actor uuid; item uuid; key text;
BEGIN
 SELECT f.shop,f.actor INTO shop,actor FROM write_fixture f;
 SELECT id INTO item FROM public.products WHERE store_id=shop LIMIT 1;
 key:='https://img.kataluu.com.br/vitrina-media/'||shop||'/product/'||gen_random_uuid()||'.webp';
 FOR op IN SELECT * FROM (VALUES
  ('gallery','UPDATE public.products SET photos=ARRAY[$2] WHERE store_id=$1 AND id IN (SELECT id FROM public.products WHERE store_id=$1 LIMIT 100)'),
  ('variant','UPDATE public.variants SET photo=$2 WHERE store_id=$1 AND id IN (SELECT id FROM public.variants WHERE store_id=$1 LIMIT 100)'),
  ('hide','UPDATE public.products SET visible=false WHERE store_id=$1 AND id IN (SELECT id FROM public.products WHERE store_id=$1 LIMIT 100)'),
  ('show','UPDATE public.products SET visible=true WHERE store_id=$1 AND archived_at IS NULL AND id IN (SELECT id FROM public.products WHERE store_id=$1 LIMIT 100)'),
  ('archive','UPDATE public.products SET visible=false,archived_at=now() WHERE store_id=$1 AND id IN (SELECT id FROM public.products WHERE store_id=$1 LIMIT 100)')
 ) AS ops(name,sql) LOOP
  EXECUTE 'EXPLAIN (ANALYZE,BUFFERS,WAL,FORMAT JSON) '||op.sql INTO plan USING shop,key;
  RAISE NOTICE 'WRITE_MUTATION % % %',mode_name,op.name,plan::text;
 END LOOP;
END $p$;
CREATE TEMP TABLE write_delete_ids AS SELECT NULL::uuid AS id WHERE false;
GRANT SELECT ON write_delete_ids TO service_role;
CREATE PROCEDURE pg_temp.delete_batch(mode_name text)
LANGUAGE plpgsql AS $p$
DECLARE f record; ids uuid[]; plan jsonb;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'service_role required';END IF;
 SELECT * INTO f FROM write_fixture;
 SELECT array_agg(id) INTO ids FROM write_delete_ids;
 EXECUTE 'EXPLAIN (ANALYZE,BUFFERS,WAL,FORMAT JSON) SELECT public.merchant_bulk_delete_products($1,$2,$3,$4)'
 INTO plan USING f.shop,f.actor,f.session_id,ids;
 RAISE NOTICE 'WRITE_MUTATION % real_bulk_delete_50 %',mode_name,plan::text;
END $p$;
\timing on
-- IMPORTANT: the commercial receipt checks xmin against txid_current().
-- A SAVEPOINT would assign a subtransaction xid and invalidate the fixture.
-- Each mode is invoked by a separate psql connection and top-level BEGIN.
SELECT :'bench_mode'='baseline' baseline_mode, :'bench_mode'='gin_on' on_mode,
 :'bench_mode' IN ('baseline','gin_on','gin_off') valid_mode \gset
\if :valid_mode
\else
 \quit 2
\endif
\if :baseline_mode
 DROP INDEX public.media_lookup_product_gallery_idx,public.media_lookup_variant_key_idx,public.media_lookup_category_key_idx,public.media_lookup_visible_category_idx;
\elif :on_mode
 ALTER INDEX public.media_lookup_product_gallery_idx SET (fastupdate=on);
\endif
SET LOCAL ROLE authenticated;
CALL pg_temp.run_import(:'bench_mode');
RESET ROLE;
CALL pg_temp.assert_import();
SELECT * FROM pg_temp.write_summary;
CALL pg_temp.mutations(:'bench_mode');
INSERT INTO write_delete_ids SELECT id FROM public.products WHERE store_id=(SELECT shop FROM write_fixture) ORDER BY id LIMIT 50;
SET LOCAL ROLE service_role;
CALL pg_temp.delete_batch(:'bench_mode');
RESET ROLE;
DO $verify_delete$
BEGIN
 IF EXISTS(SELECT 1 FROM public.products WHERE id IN (SELECT id FROM write_delete_ids))
 OR (SELECT product_count FROM public.personalized_usage_counters WHERE store_id=(SELECT shop FROM write_fixture))<>4950
 THEN RAISE EXCEPTION 'real bulk deletion failed';END IF;
END $verify_delete$;
SELECT 'WRITE_LOCKS' AS marker,locktype,mode,granted,count(*) FROM pg_locks WHERE pid=pg_backend_pid() GROUP BY locktype,mode,granted ORDER BY locktype,mode;
\timing off
ROLLBACK;
