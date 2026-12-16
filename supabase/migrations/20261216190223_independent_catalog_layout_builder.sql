BEGIN;
-- Independent catalog-builder settings. Pure, bounded normalization; no row rewrite.
CREATE OR REPLACE FUNCTION public.normalize_storefront_builder(value jsonb, layout_id text)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $fn$
 SELECT CASE WHEN jsonb_typeof(value)='object' THEN jsonb_strip_nulls(jsonb_build_object(
  'appearance', CASE WHEN jsonb_typeof(value->'appearance')='object' THEN jsonb_strip_nulls(jsonb_build_object(
    'font',CASE WHEN value#>>'{appearance,font}' IN ('moderno','editorial','classico','urbano','minimal','contemporaneo','revista','elegante','boutique','popular','moderno-serifa','editorial-limpo') THEN value#>>'{appearance,font}' END,
    'radius',CASE WHEN value#>>'{appearance,radius}' IN ('sm','md','lg') THEN value#>>'{appearance,radius}' END,
    'buttonStyle',CASE WHEN value#>>'{appearance,buttonStyle}' IN ('solid','outline') THEN value#>>'{appearance,buttonStyle}' END
  )) END,
  'home', CASE WHEN jsonb_typeof(value->'home')='array' THEN (
    SELECT coalesce(jsonb_agg(item ORDER BY pos),'[]'::jsonb) FROM (
      SELECT item,pos FROM (
        SELECT DISTINCT ON (entry->>'id') jsonb_strip_nulls(jsonb_build_object(
         'id',entry->>'id','kind',entry->>'kind',
         'title',CASE WHEN jsonb_typeof(entry->'title')='string' THEN left(entry->>'title',120) END,
         'text',CASE WHEN entry->>'kind'='text' AND jsonb_typeof(entry->'text')='string' THEN left(entry->>'text',2000) END
        )) item,pos FROM jsonb_array_elements(CASE WHEN jsonb_typeof(value->'home')='array' THEN value->'home' ELSE '[]'::jsonb END) WITH ORDINALITY AS b(entry,pos)
        WHERE jsonb_typeof(entry)='object' AND (
          ((entry->>'kind' IN ('banner','categories','products') OR (layout_id='vitrine2' AND entry->>'kind' IN ('middleBanner','bottomBanner','categoryRows','shipping','faq'))) AND entry->>'id'=entry->>'kind')
          OR (entry->>'kind'='text' AND entry->>'id' ~ '^text-[0-9a-f-]{36}$')
        ) ORDER BY entry->>'id',pos
      ) unique_blocks ORDER BY pos LIMIT 24
    ) bounded
  ) END,
  'styles', CASE WHEN jsonb_typeof(value->'styles')='object' THEN (
    SELECT coalesce(jsonb_object_agg(area,(
      SELECT coalesce(jsonb_object_agg(device,(
        SELECT coalesce(jsonb_object_agg(property,setting),'{}'::jsonb)
        FROM jsonb_each(CASE WHEN jsonb_typeof(device_value)='object' THEN device_value ELSE '{}'::jsonb END) AS p(property,setting)
        WHERE CASE
          WHEN property IN ('background','color') THEN jsonb_typeof(setting)='string' AND setting#>>'{}' ~ '^#[0-9a-fA-F]{6}$'
          WHEN property IN ('padding','radius','gap','fontSize','columns') THEN CASE WHEN jsonb_typeof(setting)='number' AND setting#>>'{}' ~ '^[0-9]{1,3}$' THEN
            CASE property WHEN 'padding' THEN (setting#>>'{}')::int BETWEEN 0 AND 80
              WHEN 'radius' THEN (setting#>>'{}')::int BETWEEN 0 AND 40
              WHEN 'gap' THEN (setting#>>'{}')::int BETWEEN 0 AND 48
              WHEN 'fontSize' THEN (setting#>>'{}')::int BETWEEN 12 AND 64
              WHEN 'columns' THEN (setting#>>'{}')::int BETWEEN 1 AND 5 END ELSE false END
          WHEN property='font' THEN jsonb_typeof(setting)='string' AND setting#>>'{}' IN ('moderno','editorial','classico','urbano','minimal','contemporaneo','revista','elegante','boutique','popular','moderno-serifa','editorial-limpo')
          WHEN property='alignment' THEN jsonb_typeof(setting)='string' AND setting#>>'{}' IN ('left','center','right')
          WHEN property='hidden' THEN jsonb_typeof(setting)='boolean'
          ELSE false END
      )),'{}'::jsonb)
      FROM jsonb_each(CASE WHEN jsonb_typeof(area_value)='object' THEN area_value ELSE '{}'::jsonb END) AS d(device,device_value)
      WHERE device IN ('desktop','mobile') AND jsonb_typeof(device_value)='object'
    )),'{}'::jsonb)
    FROM jsonb_each(CASE WHEN jsonb_typeof(value->'styles')='object' THEN value->'styles' ELSE '{}'::jsonb END) AS a(area,area_value)
    WHERE jsonb_typeof(area_value)='object' AND (area IN ('page','announcement','header','search','navigation','banner','categories','categoryCard','products','productCard','buyButton','productDetail','footer','benefits','middleBanner','bottomBanner','categoryRows','shipping','faq','collectionTiles') OR area ~ '^text-[0-9a-f-]{36}$')
  ) END
 )) END
$fn$;
-- Extend the existing allowlist in place; retain all legacy fields and semantics.
DO $patch$
DECLARE definition text; marker text:='    ''columns'',';
BEGIN
 SELECT pg_get_functiondef('public.normalize_storefront_layout_options(jsonb)'::regprocedure) INTO definition;
 IF strpos(definition,'''builder'', public.normalize_storefront_builder')=0 THEN
   IF strpos(definition,marker)=0 THEN RAISE EXCEPTION 'LAYOUT_NORMALIZER_CHANGED'; END IF;
   EXECUTE replace(definition,marker,'    ''builder'', public.normalize_storefront_builder(value->id->''builder'', id),'||chr(10)||marker);
 END IF;
END $patch$;
DO $verify$
DECLARE sample jsonb; result jsonb;
BEGIN
 sample:='{"classico":{"columns":4,"builder":{"appearance":{"font":"editorial"},"home":[{"id":"categories","kind":"categories"},{"id":"products","kind":"products"}],"styles":{"header":{"desktop":{"background":"#123456","padding":24},"mobile":{"padding":8}}}}},"colecoes":{"columns":3,"builder":{"styles":{"header":{"desktop":{"background":"#abcdef"}}}}},"vitrine2":{"heroDesktop":"","builder":{"home":[{"id":"faq","kind":"faq"}]}}}'::jsonb;
 result:=public.normalize_storefront_layout_options(sample);
 IF result#>'{classico,builder}' IS DISTINCT FROM sample#>'{classico,builder}'
 OR result#>'{colecoes,builder}' IS DISTINCT FROM sample#>'{colecoes,builder}'
 OR result#>'{vitrine2,builder}' IS DISTINCT FROM sample#>'{vitrine2,builder}'
 OR result#>>'{vitrine2,heroDesktop}' IS DISTINCT FROM '' THEN RAISE EXCEPTION 'BUILDER_ROUNDTRIP_FAILED'; END IF;
 IF public.normalize_storefront_builder('{"styles":{"header":{"desktop":{"background":"url(evil)","padding":999,"font":"invalid"}}},"home":[{"id":"faq","kind":"faq"}]}'::jsonb,'classico') IS DISTINCT FROM '{"styles":{"header":{"desktop":{}}},"home":[]}'::jsonb THEN RAISE EXCEPTION 'BUILDER_VALIDATION_FAILED'; END IF;
END $verify$;
NOTIFY pgrst, 'reload schema';
COMMIT;
