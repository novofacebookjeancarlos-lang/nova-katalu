-- Full RPC benchmark: disposable complete PG17 replay ONLY.
-- psql separate commands: setup, warm, EXPLAIN, timed measurements, rollback.
-- 5,000 is a historical over-cap simulation, not a real account entitlement.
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
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(admin,'mission01-rpc-admin@example.invalid',now());
 INSERT INTO public.platform_admins(user_id) VALUES(admin);
 SELECT current_offer_id INTO STRICT base FROM commercial_private.offer_availability WHERE service_code='plan.catalog.base';
 FOR i IN 1..2 LOOP
  actor:=gen_random_uuid();
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(actor,'mission01-rpc-'||i||'@example.invalid',now());
  shop:=public.commercial_ensure_minimal_store(actor,'mission01-rpc-fixture-'||i);
  q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1)));
  PERFORM public.commercial_accept_bundle(shop,actor,'sandbox',account::text,(q->>'quoteId')::uuid,gen_random_uuid(),q->>'quoteHash');
  PERFORM public.commercial_control_grant(admin,shop,(q->>'quoteId')::uuid,'courtesy',today,today+30,'mission01 synthetic media fixture');
 END LOOP;
END $setup$;

CREATE TEMP TABLE rpc_original AS SELECT pg_get_functiondef('commercial_private.rights(uuid)'::regprocedure) def;
-- Preparation-only exception scoped to the disposable fixture shop.
DO $prep$
DECLARE original text; changed text;
BEGIN
 SELECT def INTO original FROM rpc_original;
 changed:=replace(original,'products_count:=1000;',
  'products_count:=CASE WHEN store_row.slug=''mission01-rpc-fixture-1'' THEN 5000 ELSE 1000 END;');
 IF changed=original THEN RAISE EXCEPTION 'fixture quota anchor missing';END IF;
 EXECUTE changed;
END $prep$;
CREATE TEMP TABLE rpc_fixture(shop uuid,category uuid,logo text,banner text,category_key text,shared_key text,excess_key text);
INSERT INTO rpc_fixture
SELECT id,gen_random_uuid(),
 'vitrina-media/'||id||'/logo/'||gen_random_uuid()||'.webp',
 'vitrina-media/'||id||'/logo/'||gen_random_uuid()||'.webp',
 'vitrina-media/'||id||'/product/'||gen_random_uuid()||'.webp',
 'vitrina-media/'||id||'/product/'||gen_random_uuid()||'.webp',
 'vitrina-media/'||id||'/product/'||gen_random_uuid()||'.webp'
FROM public.stores WHERE slug='mission01-rpc-fixture-1';
UPDATE public.stores s SET published=jsonb_build_object('layoutId','classico','name','Synthetic RPC benchmark',
 'logo','https://img.kataluu.com.br/'||f.logo,'banner','https://img.kataluu.com.br/'||f.banner)
 FROM rpc_fixture f WHERE s.id=f.shop;
INSERT INTO public.categories(id,store_id,name,photo) SELECT category,shop,'Benchmark category','https://img.kataluu.com.br/'||category_key FROM rpc_fixture;
CREATE TEMP TABLE rpc_rows AS
SELECT i,gen_random_uuid() AS product,gen_random_uuid() AS variant,f.shop,f.category,
 'vitrina-media/'||f.shop||'/product/'||gen_random_uuid()||'.webp' AS product_key,
 'vitrina-media/'||f.shop||'/product/'||gen_random_uuid()||'.webp' AS variant_key,
 f.shared_key,f.excess_key
FROM rpc_fixture f CROSS JOIN generate_series(1,5000) i;
CREATE TEMP TABLE rpc_samples(size int,scenario text,version text,elapsed_ms numeric);
CREATE TEMP TABLE rpc_plans(size int,scenario text,version text,plan jsonb);
CREATE TEMP TABLE rpc_cases(scenario text,shop uuid,key text,expected boolean);
-- Individual fixture insert phase, deliberately outside measurement loops.
CREATE PROCEDURE pg_temp.prepare_rpc(n int)
LANGUAGE plpgsql AS $p$
BEGIN
 INSERT INTO public.products(id,store_id,category_id,name,price_cents,photos,visible)
 SELECT product,shop,category,'Bench '||i,1000,
 ARRAY['https://img.kataluu.com.br/'||product_key,'https://img.kataluu.com.br/'||shared_key]||
 CASE WHEN i=1 THEN ARRAY(SELECT 'https://img.kataluu.com.br/vitrina-media/'||r.shop||'/product/'||md5('extra'||g||r.shop)::uuid||'.webp' FROM generate_series(1,4) g) ELSE ARRAY[]::text[] END,true
 FROM rpc_rows r WHERE i<=n AND NOT EXISTS(SELECT 1 FROM public.products p WHERE p.id=r.product);
 INSERT INTO public.variants(id,store_id,product_id,label,stock,photo)
 SELECT variant,shop,product,'Padrão',0,'https://img.kataluu.com.br/'||CASE WHEN i=1 THEN excess_key ELSE variant_key END
 FROM rpc_rows r WHERE i<=n AND NOT EXISTS(SELECT 1 FROM public.variants v WHERE v.id=r.variant);
END $p$;
CREATE PROCEDURE pg_temp.build_cases(n int)
LANGUAGE plpgsql AS $p$
BEGIN
 TRUNCATE rpc_cases;
 INSERT INTO rpc_cases SELECT 'logo',shop,logo,true FROM rpc_fixture
 UNION ALL SELECT 'banner',shop,banner,true FROM rpc_fixture
 UNION ALL SELECT 'category',shop,category_key,true FROM rpc_fixture
 UNION ALL SELECT 'shared',shop,shared_key,true FROM rpc_fixture
 UNION ALL SELECT 'excess',shop,excess_key,false FROM rpc_fixture
 UNION ALL SELECT 'miss',shop,'vitrina-media/'||shop||'/product/'||gen_random_uuid()||'.webp',false FROM rpc_fixture
 UNION ALL SELECT 'product',shop,product_key,true FROM rpc_rows WHERE i=n
 UNION ALL SELECT 'variant',shop,variant_key,true FROM rpc_rows WHERE i=n;
END $p$;
GRANT SELECT ON rpc_cases TO service_role;
GRANT INSERT ON rpc_samples,rpc_plans TO service_role;
CREATE PROCEDURE pg_temp.measure_rpc(n int)
LANGUAGE plpgsql AS $p$
DECLARE c record; j int; first text; fn text; plan jsonb; started timestamptz; actual boolean;
BEGIN
 FOR c IN SELECT * FROM rpc_cases ORDER BY scenario LOOP
  -- Both versions see exactly the same snapshot and authorization data.
  IF public.public_media_reference_allowed(c.shop,c.key) IS DISTINCT FROM c.expected
  OR public.public_media_reference_allowed_indexed(c.shop,c.key) IS DISTINCT FROM c.expected
  THEN RAISE EXCEPTION 'RPC parity failed % %',n,c.scenario;END IF;
  FOREACH fn IN ARRAY ARRAY['before','after'] LOOP
   EXECUTE 'EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT public.'||
     CASE WHEN fn='before' THEN 'public_media_reference_allowed' ELSE 'public_media_reference_allowed_indexed' END||'($1,$2)'
     INTO plan USING c.shop,c.key;
   INSERT INTO rpc_plans VALUES(n,c.scenario,fn,plan);
  END LOOP;
  FOR j IN 1..20 LOOP
   FOREACH fn IN ARRAY CASE WHEN j%2=0 THEN ARRAY['after','before'] ELSE ARRAY['before','after'] END LOOP
    started:=clock_timestamp();
    IF fn='before' THEN actual:=public.public_media_reference_allowed(c.shop,c.key);
    ELSE actual:=public.public_media_reference_allowed_indexed(c.shop,c.key);END IF;
    INSERT INTO rpc_samples VALUES(n,c.scenario,fn,extract(epoch FROM clock_timestamp()-started)*1000);
    IF actual IS DISTINCT FROM c.expected THEN RAISE EXCEPTION 'RPC parity sample failed';END IF;
   END LOOP;
  END LOOP;
 END LOOP;
END $p$;
-- All inserts above cap are isolated preparation. Restore canonical rights
-- before each measurement and reapply temporary fixture cap only to prepare.
CREATE PROCEDURE pg_temp.fixture_cap(enable boolean)
LANGUAGE plpgsql AS $p$
DECLARE original text;
BEGIN
 SELECT def INTO original FROM rpc_original;
 IF enable THEN original:=replace(original,'products_count:=1000;',
 'products_count:=CASE WHEN store_row.slug=''mission01-rpc-fixture-1'' THEN 5000 ELSE 1000 END;');END IF;
 EXECUTE original;
END $p$;
\timing on
CALL pg_temp.prepare_rpc(100);
CALL pg_temp.fixture_cap(false);
ANALYZE public.products; ANALYZE public.variants; ANALYZE public.categories;
CALL pg_temp.build_cases(100);
SET LOCAL ROLE service_role;
CALL pg_temp.measure_rpc(100);
RESET ROLE;
CALL pg_temp.fixture_cap(true);
CALL pg_temp.prepare_rpc(500);
CALL pg_temp.fixture_cap(false);
ANALYZE public.products; ANALYZE public.variants;
CALL pg_temp.build_cases(500);
SET LOCAL ROLE service_role;
CALL pg_temp.measure_rpc(500);
RESET ROLE;
CALL pg_temp.fixture_cap(true);
CALL pg_temp.prepare_rpc(1000);
CALL pg_temp.fixture_cap(false);
ANALYZE public.products; ANALYZE public.variants;
CALL pg_temp.build_cases(1000);
SET LOCAL ROLE service_role;
CALL pg_temp.measure_rpc(1000);
RESET ROLE;
CALL pg_temp.fixture_cap(true);
CALL pg_temp.prepare_rpc(5000);
CALL pg_temp.fixture_cap(false);
ANALYZE public.products; ANALYZE public.variants;
CALL pg_temp.build_cases(5000);
SET LOCAL ROLE service_role;
CALL pg_temp.measure_rpc(5000);
RESET ROLE;
-- Separate denial states with the full 5,000-product fixture.
UPDATE public.stores SET suspended_at=now() WHERE id=(SELECT shop FROM rpc_fixture);
TRUNCATE rpc_cases;
INSERT INTO rpc_cases SELECT 'suspended',shop,logo,false FROM rpc_fixture;
SET LOCAL ROLE service_role;
CALL pg_temp.measure_rpc(5000);
RESET ROLE;
UPDATE public.stores SET suspended_at=null WHERE id=(SELECT shop FROM rpc_fixture);
UPDATE commercial_private.grants SET revoked_at=now() WHERE store_id=(SELECT shop FROM rpc_fixture);
TRUNCATE rpc_cases;
INSERT INTO rpc_cases SELECT 'no_access',shop,logo,false FROM rpc_fixture;
SET LOCAL ROLE service_role;
CALL pg_temp.measure_rpc(5000);
RESET ROLE;
\timing off
SELECT 'RPC_BENCH' AS marker,s.size,s.scenario,s.version,count(*) samples,
 round(avg(s.elapsed_ms),3) mean_ms,round(percentile_cont(.5) WITHIN GROUP(ORDER BY elapsed_ms)::numeric,3) median_ms,
 round(percentile_cont(.95) WITHIN GROUP(ORDER BY elapsed_ms)::numeric,3) p95_ms,round(max(elapsed_ms),3) max_ms,
 (p.plan#>>'{0,Plan,Shared Hit Blocks}')::bigint+(p.plan#>>'{0,Plan,Shared Read Blocks}')::bigint buffers
FROM rpc_samples s JOIN rpc_plans p USING(size,scenario,version)
GROUP BY s.size,s.scenario,s.version,p.plan ORDER BY s.size,s.scenario,s.version;
SELECT 'RPC_PLAN' AS marker,size,scenario,version,plan::text FROM rpc_plans ORDER BY size,scenario,version;
ROLLBACK;
