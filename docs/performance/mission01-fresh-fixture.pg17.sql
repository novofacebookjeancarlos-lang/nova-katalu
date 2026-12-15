-- Only in a network-none PostgreSQL clone; no fixture quota overrides.
\set ON_ERROR_STOP on
BEGIN;
DO $setup$
DECLARE actor uuid; admin uuid:=gen_random_uuid(); account uuid:=gen_random_uuid(); shop uuid; base uuid; q jsonb; i int;
 today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 IF (SELECT id FROM eva_isolated.marker) IS DISTINCT FROM 'synthetic-only' THEN RAISE EXCEPTION 'ISOLATED_DATABASE_REQUIRED';END IF;
 UPDATE public.platform_billing_environment SET environment='sandbox' WHERE singleton;
 INSERT INTO billing_private.accounts(environment,account_id,wallet_id) VALUES('sandbox',account,gen_random_uuid());
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(admin,'mission01-fresh-admin@example.invalid',now());
 INSERT INTO public.platform_admins(user_id) VALUES(admin);
 SELECT current_offer_id INTO STRICT base FROM commercial_private.offer_availability WHERE service_code='plan.catalog.base';
 FOR i IN 1..2 LOOP
  actor:=gen_random_uuid();
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(actor,'mission01-fresh-'||i||'@example.invalid',now());
  shop:=public.commercial_ensure_minimal_store(actor,'mission01-fresh-fixture-'||i);
  q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1)));
  PERFORM public.commercial_accept_bundle(shop,actor,'sandbox',account::text,(q->>'quoteId')::uuid,gen_random_uuid(),q->>'quoteHash');
  PERFORM public.commercial_control_grant(admin,shop,(q->>'quoteId')::uuid,'courtesy',today,today+30,'mission01 synthetic media fixture');
 END LOOP;
END $setup$;


CREATE SCHEMA mission01_fresh;
CREATE TABLE mission01_fresh.params AS
SELECT id AS shop,owner_id AS actor,
 (SELECT id FROM public.stores WHERE slug='mission01-fresh-fixture-2') AS other_shop
FROM public.stores WHERE slug='mission01-fresh-fixture-1';
UPDATE public.stores SET published=jsonb_build_object('layoutId','classico','name','Synthetic fresh benchmark')
WHERE id=(SELECT shop FROM mission01_fresh.params);
CREATE FUNCTION mission01_fresh.photo(shop uuid,label text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
 SELECT 'https://img.kataluu.com.br/vitrina-media/'||shop||'/product/'||md5(label)::uuid||'.webp'
$$;
CREATE TABLE mission01_fresh.expected AS
SELECT i,shop,CASE WHEN i%2=0 THEN 'Fixture A' ELSE 'Fixture B' END category,
 jsonb_build_object('name','Fresh product '||i,'category',CASE WHEN i%2=0 THEN 'Fixture A' ELSE 'Fixture B' END,
 'description','Synthetic','price_cents',1000,
 'photos',(SELECT jsonb_agg(mission01_fresh.photo(shop,'gallery-'||i||'-'||j) ORDER BY j) FROM generate_series(1,4) j),
 'variants',jsonb_build_array(
 jsonb_build_object('label','P','stock',2,'photo',mission01_fresh.photo(shop,'variant-'||i||'-1'),'sku','FRESH-'||i||'-P'),
 jsonb_build_object('label','M','stock',3,'photo',mission01_fresh.photo(shop,'variant-'||i||'-2'),'sku','FRESH-'||i||'-M')),
 'visible',true) AS payload
FROM mission01_fresh.params CROSS JOIN generate_series(1,1000) i;
CREATE TABLE mission01_fresh.batches AS
SELECT (i-1)/100+1 batch,shop,jsonb_agg(payload ORDER BY i) payload,
 jsonb_build_array(jsonb_build_object('name','Fixture A','photo',mission01_fresh.photo(shop,'category-A')),
 jsonb_build_object('name','Fixture B','photo',mission01_fresh.photo(shop,'category-B'))) category_photos
FROM mission01_fresh.expected GROUP BY (i-1)/100+1,shop;
CREATE TABLE mission01_fresh.samples(batch int,elapsed_ms numeric,buffers bigint,wal_bytes numeric,index_bytes bigint,plan jsonb);
CREATE TABLE mission01_fresh.read_samples(n int,scenario text,elapsed_ms numeric);
GRANT USAGE ON SCHEMA mission01_fresh TO authenticated,service_role;
GRANT SELECT ON mission01_fresh.params,mission01_fresh.batches,mission01_fresh.expected TO authenticated,service_role;
GRANT INSERT ON mission01_fresh.samples TO authenticated;
GRANT INSERT ON mission01_fresh.read_samples TO service_role;
CREATE PROCEDURE mission01_fresh.import_batch(n int)
LANGUAGE plpgsql AS $p$
DECLARE b record; plan jsonb;
BEGIN
 IF current_user<>'authenticated' THEN RAISE EXCEPTION 'authenticated role required';END IF;
 SELECT * INTO STRICT b FROM mission01_fresh.batches WHERE batch=n;
 EXECUTE 'EXPLAIN (ANALYZE,BUFFERS,WAL,FORMAT JSON) SELECT public.commercial_import_catalog_atomic($1,$2,$3,$4,$5)'
 INTO plan USING b.shop,encode(sha256(convert_to('fresh-'||n,'UTF8')),'hex'),ARRAY['Fixture A','Fixture B'],b.payload,b.category_photos;
 INSERT INTO mission01_fresh.samples VALUES(n,(plan->0->>'Execution Time')::numeric,
 coalesce((plan#>>'{0,Plan,Shared Hit Blocks}')::bigint,0)+coalesce((plan#>>'{0,Plan,Shared Read Blocks}')::bigint,0),
 coalesce((plan#>>'{0,Plan,WAL Bytes}')::numeric,0),
 (SELECT coalesce(sum(pg_relation_size(c.oid)),0) FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='public' AND c.relname LIKE 'media_lookup_%_idx'),plan);
END $p$;
CREATE PROCEDURE mission01_fresh.assert_data(n int)
LANGUAGE plpgsql AS $p$
DECLARE tenant uuid; other uuid;
BEGIN
 SELECT shop,other_shop INTO tenant,other FROM mission01_fresh.params;
 IF (SELECT count(*) FROM public.products WHERE store_id=tenant)<>n
 OR (SELECT count(*) FROM public.variants WHERE store_id=tenant)<>2*n
 OR (SELECT sum(stock) FROM public.variants WHERE store_id=tenant)<>5*n
 OR (SELECT product_count FROM public.personalized_usage_counters WHERE store_id=tenant)<>n
 OR (SELECT count(*) FROM public.categories WHERE store_id=tenant)<>2
 OR (SELECT count(*) FROM public.catalog_imports WHERE store_id=tenant)<>n/100
 OR EXISTS(SELECT 1 FROM public.products WHERE store_id=other)
 OR EXISTS(SELECT 1 FROM public.variants WHERE store_id=other)
 THEN RAISE EXCEPTION 'FRESH_INTEGRITY_COUNTS %',n;END IF;
 IF EXISTS(SELECT 1 FROM mission01_fresh.expected e
 LEFT JOIN public.products p ON p.store_id=tenant AND p.name=e.payload->>'name'
 LEFT JOIN public.categories c ON c.id=p.category_id AND c.store_id=tenant
 WHERE e.i<=n AND (p.id IS NULL OR p.photos IS DISTINCT FROM ARRAY(SELECT jsonb_array_elements_text(e.payload->'photos'))
 OR p.price_cents<>1000 OR p.visible IS DISTINCT FROM true OR c.name IS DISTINCT FROM e.category
 OR c.photo IS DISTINCT FROM mission01_fresh.photo(tenant,CASE e.category WHEN 'Fixture A' THEN 'category-A' ELSE 'category-B' END)
 OR NOT EXISTS(SELECT 1 FROM public.variants v WHERE v.product_id=p.id AND v.store_id=tenant AND v.label='P' AND v.stock=2 AND v.photo=e.payload#>>'{variants,0,photo}')
 OR NOT EXISTS(SELECT 1 FROM public.variants v WHERE v.product_id=p.id AND v.store_id=tenant AND v.label='M' AND v.stock=3 AND v.photo=e.payload#>>'{variants,1,photo}')))
 THEN RAISE EXCEPTION 'FRESH_INTEGRITY_CONTENT %',n;END IF;
 RAISE NOTICE 'FRESH_INTEGRITY % products, % variants, % stock, exact gallery/variant/category photos, receipts, counters, isolation PASS',n,2*n,5*n;
END $p$;
CREATE PROCEDURE mission01_fresh.measure_reads(n int,mode text)
LANGUAGE plpgsql AS $p$
DECLARE c record; tenant uuid; key text; fn text; actual boolean; started timestamptz; j int;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'service role required';END IF;
 SELECT shop INTO tenant FROM mission01_fresh.params;
 fn:=CASE WHEN mode='baseline' THEN 'public_media_reference_allowed' ELSE 'public_media_reference_allowed_indexed' END;
 FOR c IN SELECT * FROM (VALUES
 ('gallery',mission01_fresh.photo(tenant,'gallery-'||n||'-4'),true),
 ('variant',mission01_fresh.photo(tenant,'variant-'||n||'-2'),true),
 ('category',mission01_fresh.photo(tenant,'category-A'),true),
 ('miss',mission01_fresh.photo(tenant,'never-present'),false)) cases(scenario,url,allowed)
 LOOP
  key:=replace(c.url,'https://img.kataluu.com.br/','');
  EXECUTE 'SELECT public.'||fn||'($1,$2)' INTO actual USING tenant,key;
  IF actual IS DISTINCT FROM c.allowed THEN RAISE EXCEPTION 'FRESH_READ_PARITY';END IF;
  FOR j IN 1..20 LOOP
   started:=clock_timestamp();
   EXECUTE 'SELECT public.'||fn||'($1,$2)' INTO actual USING tenant,key;
   INSERT INTO mission01_fresh.read_samples VALUES(n,c.scenario,extract(epoch FROM clock_timestamp()-started)*1000);
   IF actual IS DISTINCT FROM c.allowed THEN RAISE EXCEPTION 'FRESH_READ_PARITY';END IF;
  END LOOP;
 END LOOP;
END $p$;
CREATE PROCEDURE mission01_fresh.assert_denial(n int)
LANGUAGE plpgsql AS $p$
DECLARE b record; tenant uuid; other uuid; altered jsonb; digest text;
BEGIN
 IF current_user<>'authenticated' THEN RAISE EXCEPTION 'authenticated role required';END IF;
 SELECT shop,other_shop INTO tenant,other FROM mission01_fresh.params;
 SELECT * INTO STRICT b FROM mission01_fresh.batches WHERE batch=1;
 IF public.commercial_import_catalog_atomic(tenant,encode(sha256(convert_to('fresh-1','UTF8')),'hex'),ARRAY['Fixture A','Fixture B'],b.payload,b.category_photos) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'FRESH_REPLAY';END IF;
 BEGIN
  PERFORM public.commercial_import_catalog_atomic(other,repeat('f',64),ARRAY['Fixture A','Fixture B'],b.payload,b.category_photos);
  RAISE EXCEPTION 'FRESH_CROSS_TENANT_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF n=100 THEN
  altered:=jsonb_build_array(jsonb_set(b.payload->0,'{photos}',(b.payload->0->'photos')||to_jsonb(mission01_fresh.photo(tenant,'seventh'))));
  BEGIN
   PERFORM public.commercial_import_catalog_atomic(tenant,repeat('7',64),ARRAY['Fixture A','Fixture B'],altered,b.category_photos);
   RAISE EXCEPTION 'FRESH_PHOTO_CAP_ACCEPTED';
  EXCEPTION WHEN insufficient_privilege THEN
   IF SQLERRM<>'COMMERCIAL_LIMIT_REACHED' THEN RAISE;END IF;
  END;
 END IF;
 IF n=1000 THEN
  BEGIN
   PERFORM public.commercial_import_catalog_atomic(tenant,repeat('8',64),ARRAY['Fixture A','Fixture B'],jsonb_build_array(b.payload->0),b.category_photos);
   RAISE EXCEPTION 'FRESH_PRODUCT_CAP_ACCEPTED';
  EXCEPTION WHEN insufficient_privilege THEN
   IF SQLERRM<>'COMMERCIAL_LIMIT_REACHED' THEN RAISE;END IF;
  END;
 END IF;
 RAISE NOTICE 'FRESH_DENIAL % idempotency, tenant and applicable cap PASS',n;
END $p$;
COMMIT;
