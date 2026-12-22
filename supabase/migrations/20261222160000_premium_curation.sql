BEGIN;
SET LOCAL lock_timeout='5s';
DO $migration$
DECLARE
 definition text := pg_get_functiondef('public.normalize_storefront_layout_options(jsonb)'::regprocedure);
 marker constant text := '''columns'', case when value->id->>''columns''';
 replacement constant text := $fields$
    'premiumHomeProductIds', case when id in ('premium-masculino','premium-showroom') and jsonb_typeof(value->id->'premiumHomeProductIds')='array' then
      (select coalesce(jsonb_agg(product_id order by first_pos),'[]'::jsonb)
       from (select product_id,min(pos) first_pos from jsonb_array_elements_text(value->id->'premiumHomeProductIds') with ordinality e(product_id,pos)
         where product_id ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
         group by product_id order by first_pos limit 12) valid_products)
    end,
    'premiumCategoryOrder', case when id in ('premium-masculino','premium-showroom') and jsonb_typeof(value->id->'premiumCategoryOrder')='array' then
      (select coalesce(jsonb_agg(category order by first_pos),'[]'::jsonb)
       from (select category,min(pos) first_pos from jsonb_array_elements(value->id->'premiumCategoryOrder') with ordinality e(raw,pos)
         cross join lateral (select raw#>>'{}' as category) txt
         where jsonb_typeof(raw)='string' and length(category) between 1 and 180
         group by category order by first_pos limit 100) valid_categories)
    end,
    'columns', case when value->id->>'columns'$fields$;
BEGIN
 IF position('premiumHomeProductIds' in definition)=0 THEN
   IF (length(definition)-length(replace(definition,marker,'')))/length(marker)<>1
      OR position('premium-showroom' in definition)=0 THEN
     RAISE EXCEPTION 'PREMIUM_CURATION_NORMALIZER_BASE_CHANGED';
   END IF;
   EXECUTE replace(definition,marker,replacement);
 END IF;
 IF public.normalize_storefront_layout_options('{"premium-showroom":{"premiumHomeProductIds":["10000000-0000-0000-0000-000000000001","invalid","10000000-0000-0000-0000-000000000001"],"premiumCategoryOrder":["Série A","Série A",12,"Internacional"]},"classico":{"premiumHomeProductIds":["10000000-0000-0000-0000-000000000001"]}}'::jsonb)
    #>'{premium-showroom,premiumHomeProductIds}' IS DISTINCT FROM '["10000000-0000-0000-0000-000000000001"]'::jsonb
    OR public.normalize_storefront_layout_options('{"premium-masculino":{"premiumCategoryOrder":["Série A","Série A",12,"Internacional"]}}'::jsonb)
    #>'{premium-masculino,premiumCategoryOrder}' IS DISTINCT FROM '["Série A","Internacional"]'::jsonb
    OR public.normalize_storefront_layout_options('{"classico":{"premiumHomeProductIds":["10000000-0000-0000-0000-000000000001"]}}'::jsonb)
    #>'{classico,premiumHomeProductIds}' IS NOT NULL THEN
   RAISE EXCEPTION 'PREMIUM_CURATION_ROUNDTRIP_FAILED';
 END IF;
END
$migration$;
COMMIT;
