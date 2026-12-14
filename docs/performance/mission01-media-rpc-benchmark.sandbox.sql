-- Full RPC measurement on a synthetic active account in isolated PG17.
-- The selected account must be empty. All fixture writes are rolled back.
BEGIN;
SET LOCAL statement_timeout='45s';
CREATE TEMP TABLE mission01_rpc_samples(scenario text,variant text,elapsed_ms numeric);
CREATE TEMP TABLE mission01_rpc_plans(scenario text,before_plan jsonb,after_plan jsonb);
DO $bench$
DECLARE shop uuid; p uuid; key text; target text; cap integer; result boolean;
 plan1 jsonb;plan2 jsonb; scenario text; started timestamptz; i integer; k integer;
BEGIN
 SELECT s.id INTO shop FROM public.stores s WHERE (commercial_private.rights(s.id)->>'allowed')::boolean
 AND NOT EXISTS(SELECT 1 FROM public.products p WHERE p.store_id=s.id) LIMIT 1;
 IF shop IS NULL THEN RAISE EXCEPTION 'empty synthetic active account required';END IF;
 cap:=least(100,(commercial_private.rights(shop)->'limits'->>'products')::int);
 IF cap<>100 THEN RAISE EXCEPTION '100 products required';END IF;
 UPDATE public.stores SET published=jsonb_build_object('layoutId','classico','name','Synthetic media benchmark') WHERE id=shop;
 FOR i IN 1..cap LOOP
  p:=gen_random_uuid();
  key:='vitrina-media/'||shop||'/product/'||gen_random_uuid()||'.webp';
  INSERT INTO public.products(id,store_id,name,price_cents,photos,visible) VALUES(p,shop,'Synthetic '||i,1000,
   ARRAY['https://img.kataluu.com.br/'||key,'https://img.kataluu.com.br/vitrina-media/'||shop||'/product/'||gen_random_uuid()||'.webp'],true);
  INSERT INTO public.variants(id,store_id,product_id,label,stock,photo) VALUES(gen_random_uuid(),shop,p,'Padrão',0,
    'https://img.kataluu.com.br/vitrina-media/'||shop||'/product/'||gen_random_uuid()||'.webp');
  IF i=cap THEN target:=key;END IF;
 END LOOP;
 ANALYZE public.products; ANALYZE public.variants;
 FOREACH scenario IN ARRAY ARRAY['hit','miss'] LOOP
  key:=CASE WHEN scenario='hit' THEN target ELSE 'vitrina-media/'||shop||'/product/'||gen_random_uuid()||'.webp' END;
  IF public.public_media_reference_allowed(shop,key) IS DISTINCT FROM public.public_media_reference_allowed_indexed(shop,key)
    OR public.public_media_reference_allowed_indexed(shop,key) IS DISTINCT FROM (scenario='hit') THEN RAISE EXCEPTION 'RPC parity';END IF;
  EXECUTE 'EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT public.public_media_reference_allowed($1,$2)' INTO plan1 USING shop,key;
  EXECUTE 'EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT public.public_media_reference_allowed_indexed($1,$2)' INTO plan2 USING shop,key;
  INSERT INTO mission01_rpc_plans VALUES(scenario,plan1,plan2);
  FOR k IN 1..5 LOOP
   started:=clock_timestamp();result:=public.public_media_reference_allowed(shop,key);
   INSERT INTO mission01_rpc_samples VALUES(scenario,'before',extract(epoch FROM clock_timestamp()-started)*1000);
   started:=clock_timestamp();result:=public.public_media_reference_allowed_indexed(shop,key);
   INSERT INTO mission01_rpc_samples VALUES(scenario,'after',extract(epoch FROM clock_timestamp()-started)*1000);
  END LOOP;
 END LOOP;
END $bench$;
SELECT s.scenario,s.variant,round(avg(s.elapsed_ms),3) avg_ms,
 round(percentile_cont(.95) WITHIN GROUP(ORDER BY s.elapsed_ms)::numeric,3) p95_ms,
 count(*) AS samples,
 CASE WHEN s.variant='before' THEN (p.before_plan#>>'{0,Plan,Shared Hit Blocks}')::bigint+(p.before_plan#>>'{0,Plan,Shared Read Blocks}')::bigint
 ELSE (p.after_plan#>>'{0,Plan,Shared Hit Blocks}')::bigint+(p.after_plan#>>'{0,Plan,Shared Read Blocks}')::bigint END AS explain_shared_buffers
 FROM mission01_rpc_samples s JOIN mission01_rpc_plans p USING(scenario)
 GROUP BY s.scenario,s.variant,p.before_plan,p.after_plan ORDER BY s.scenario,s.variant;
ROLLBACK;
