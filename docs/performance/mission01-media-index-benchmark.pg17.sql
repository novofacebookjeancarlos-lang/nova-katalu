-- Synthetic index microbenchmark. Run only in isolated PG17, never production.
-- Measures lookup components (not network, rights or complete RPC).
BEGIN;
CREATE TEMP TABLE media_bench_products(store_id uuid,id uuid,photos text[],visible boolean,PRIMARY KEY(store_id,id));
CREATE TEMP TABLE media_bench_variants(store_id uuid,product_id uuid,id uuid,photo text);
CREATE INDEX ON media_bench_products USING gin(commercial_private.media_lookup_keys(photos)) WITH (fastupdate=off) WHERE visible;
CREATE INDEX ON media_bench_variants(store_id,commercial_private.media_lookup_key(photo),product_id) WHERE photo IS NOT NULL;
CREATE INDEX ON media_bench_variants(store_id,product_id);
CREATE TEMP TABLE media_bench_results(stores int,hot_products int,total_products int,scenario text,before_ms numeric,after_ms numeric,before_buffers bigint,after_buffers bigint,before_plan jsonb,after_plan jsonb);
DO $bench$
DECLARE cfg record; shop uuid:=md5('shop1')::uuid; wanted text; plan1 jsonb; plan2 jsonb; scenario text; old_sql text; new_sql text;
BEGIN
 FOR cfg IN SELECT * FROM (VALUES(1,100),(10,500),(100,1000),(500,5000)) cfg(stores,hot_products) LOOP
  TRUNCATE media_bench_products,media_bench_variants;
  INSERT INTO media_bench_products
   SELECT md5('shop'||s)::uuid,md5('product'||s||':'||p)::uuid,
     ARRAY(SELECT 'https://app.kataluu.com.br/api/media?key='||replace('vitrina-media/'||md5('shop'||s)::uuid||'/product/'||md5('photo'||s||':'||p||':'||i)::uuid||'.webp','/','%2F') FROM generate_series(1,4) i),
     p%20<>0
   FROM generate_series(1,cfg.stores) s
   CROSS JOIN LATERAL generate_series(1,CASE WHEN s=1 THEN cfg.hot_products ELSE 100 END) p;
  INSERT INTO media_bench_variants
   SELECT p.store_id,p.id,md5(p.id::text||':'||i)::uuid,
    'https://img.kataluu.com.br/vitrina-media/'||p.store_id||'/product/'||md5('variant'||p.id||':'||i)::uuid||'.webp'
   FROM media_bench_products p CROSS JOIN generate_series(1,2) i;
  ANALYZE media_bench_products; ANALYZE media_bench_variants;
  -- Exact same URL normalization and visible/ref predicate. The baseline
  -- enumerates all gallery+variant references of the shop; new query locates
  -- candidates first. Canonical rank/rights are measured separately.
  old_sql:='SELECT EXISTS(SELECT 1 FROM (SELECT unnest(p.photos) url FROM media_bench_products p WHERE p.store_id=$1 AND p.visible UNION ALL SELECT v.photo FROM media_bench_variants v JOIN media_bench_products p ON p.store_id=v.store_id AND p.id=v.product_id WHERE v.store_id=$1 AND p.visible) refs WHERE commercial_private.media_lookup_key(refs.url)=$2)';
  new_sql:='WITH gallery_hits AS MATERIALIZED (SELECT p.store_id,p.id FROM media_bench_products p WHERE p.visible AND commercial_private.media_lookup_keys(p.photos) @> ARRAY[$2]) SELECT EXISTS(SELECT 1 FROM gallery_hits p WHERE p.store_id=$1 UNION ALL SELECT 1 FROM media_bench_variants v JOIN media_bench_products p ON p.store_id=v.store_id AND p.id=v.product_id WHERE v.store_id=$1 AND v.photo IS NOT NULL AND p.visible AND commercial_private.media_lookup_key(v.photo)=$2)';
  FOREACH scenario IN ARRAY ARRAY['hit','miss'] LOOP
   wanted:=CASE WHEN scenario='hit' THEN 'vitrina-media/'||shop||'/product/'||md5('photo1:'||(cfg.hot_products-1)||':4')::uuid||'.webp' ELSE 'vitrina-media/'||shop||'/product/'||md5('missing')::uuid||'.webp' END;
   EXECUTE 'EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) '||old_sql INTO plan1 USING shop,wanted;
   EXECUTE 'EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) '||new_sql INTO plan2 USING shop,wanted;
   INSERT INTO media_bench_results VALUES(cfg.stores,cfg.hot_products,cfg.hot_products+(cfg.stores-1)*100,scenario,
    (plan1->0->>'Execution Time')::numeric,(plan2->0->>'Execution Time')::numeric,
    coalesce((plan1#>>'{0,Plan,Local Hit Blocks}')::bigint,0)+coalesce((plan1#>>'{0,Plan,Local Read Blocks}')::bigint,0),
    coalesce((plan2#>>'{0,Plan,Local Hit Blocks}')::bigint,0)+coalesce((plan2#>>'{0,Plan,Local Read Blocks}')::bigint,0),
    plan1,plan2);
  END LOOP;
 END LOOP;
END $bench$;
SELECT stores,hot_products,total_products,scenario,before_ms,after_ms,before_buffers,after_buffers,
 after_plan::text LIKE '%Bitmap Index Scan%' OR after_plan::text LIKE '%Index Scan%' OR after_plan::text LIKE '%Index Only Scan%' AS index_used
 FROM media_bench_results ORDER BY stores,scenario;
ROLLBACK;
