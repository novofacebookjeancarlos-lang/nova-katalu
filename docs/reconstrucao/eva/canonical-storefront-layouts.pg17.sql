-- Restrict the existing layout authority; no new persistent objects and no DROP.
-- Preserve the current classico options; otherwise move options from the selected retired layout.
-- Execute in one transaction (Supabase migration runner / PG17 replay).
SET LOCAL lock_timeout='5s';
LOCK TABLE public.stores IN SHARE ROW EXCLUSIVE MODE;
CREATE OR REPLACE FUNCTION public.normalize_storefront_layout_options(value jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_object_agg(id, jsonb_strip_nulls(jsonb_build_object(
    'columns', case when value->id->>'columns' ~ '^[1-6]$' then least(5,(value->id->>'columns')::int) end,
    'showRelated', value->id->'showRelated' is distinct from 'false'::jsonb,
    'sections', case when jsonb_typeof(value->id->'sections') = 'array' then
      (select coalesce(jsonb_agg(name order by first_position), '[]'::jsonb)
       from (select name,min(pos) as first_position
         from jsonb_array_elements_text(value->id->'sections') with ordinality as items(name,pos)
         where name in ('banner','categories','products') group by name) distinct_sections)
    end
 ))), '{}'::jsonb)
 from unnest(array['colecoes','classico']) as id
 where jsonb_typeof(value->id) = 'object'
$function$;

CREATE OR REPLACE FUNCTION public.normalize_storefront_theme(value jsonb, mode text)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select jsonb_strip_nulls(jsonb_build_object(
  'schemaVersion', 1,
    'palette', (
      select jsonb_object_agg(color_key, lower(value #>> array['palette', color_key]))
      from unnest(array['background','surface','text','primary','promotion']) as keys(color_key)
      where value #>> array['palette', color_key] ~ '^#[0-9A-Fa-f]{6}$'
      having count(*) = 5
    ),
  
  'layoutId', case when value->>'layoutId' in ('colecoes','classico')
    then value->>'layoutId' else 'classico' end,
  'name', left(value->>'name',120), 'segment', left(value->>'segment',180), 'headline', left(value->>'headline',100),
  'logo', case when value->>'logo' ~ '^https?://' then value->>'logo' end,
  'banner', case when value->>'banner' ~ '^https?://' then value->>'banner' end,
  'banners', case when jsonb_typeof(value->'banners')='array' then (select coalesce(jsonb_agg(url order by first_pos),'[]'::jsonb) from (select url,min(pos) first_pos from jsonb_array_elements_text(value->'banners') with ordinality e(url,pos) where url ~ '^https?://' and length(url)<=2048 group by url order by first_pos limit 10) items) end,
  'accent', case when value->>'accent' ~ '^#[[:xdigit:]]{6}$' then value->>'accent' end,
  'font', case when value->>'font' in ('moderno','editorial','classico','urbano','minimal','contemporaneo','revista','elegante','boutique','popular','moderno-serifa','editorial-limpo') then value->>'font' end,
  'radius', case when value->>'radius' in ('sm','md','lg') then value->>'radius' end,
  'buttonStyle', case when value->>'buttonStyle' in ('solid','outline') then value->>'buttonStyle' end,
  'whatsapp', left(value->>'whatsapp',40),
  'settingsByLayout', public.normalize_storefront_layout_options(value->'settingsByLayout'),
  'settings', jsonb_build_object(
   'footer', public.normalize_storefront_footer(value#>'{settings,footer}'),
   'purchaseMode', case when mode = 'storefront' then 'both'
    when value#>>'{settings,purchaseMode}' in ('whatsapp','both','bag','browse') then value#>>'{settings,purchaseMode}' else 'both' end,
   'showPrice', case when mode = 'storefront' then true else value#>'{settings,showPrice}' is distinct from 'false'::jsonb end,
   'showSearch', value#>'{settings,showSearch}' is distinct from 'false'::jsonb,
   'showCategories', value#>'{settings,showCategories}' is distinct from 'false'::jsonb,
   'showSoldOut', value#>'{settings,showSoldOut}' is distinct from 'false'::jsonb,
   'showPromotion', value#>'{settings,showPromotion}' is distinct from 'false'::jsonb,
   'allowPickup', case when jsonb_typeof(value#>'{settings,allowPickup}')='boolean' then value#>'{settings,allowPickup}' end,
   'originPostalCode', case when value#>>'{settings,originPostalCode}' ~ '^[0-9]{8}$' then value#>>'{settings,originPostalCode}' end,
   'announcement', left(value#>>'{settings,announcement}',100),
   'addLabel', left(value#>>'{settings,addLabel}',40),
   'installments',case when value#>>'{settings,installments}' ~ '^([1-9]|1[0-9]|2[0-4])$' then (value#>>'{settings,installments}')::integer end,
   'pixPercent',case when value#>>'{settings,pixPercent}' ~ '^[0-9]{1,2}(\.[0-9]{1,4})?$' then case when (value#>>'{settings,pixPercent}')::numeric between 0 and 50 then (value#>>'{settings,pixPercent}')::numeric end end
  )
 ))
$function$;


DO $layout_cutover$
DECLARE row_before record; draft_target jsonb; published_target jsonb; row_after record;
BEGIN
 FOR row_before IN SELECT id,draft,published,sales_mode,draft_revision FROM public.stores FOR UPDATE LOOP
  draft_target := row_before.draft;
  published_target := row_before.published;
  IF draft_target IS NOT NULL AND draft_target->>'layoutId' NOT IN ('colecoes','classico') AND jsonb_typeof(draft_target->'settingsByLayout'->(draft_target->>'layoutId'))='object' AND NOT (coalesce(draft_target->'settingsByLayout','{}'::jsonb) ? 'classico') THEN
   draft_target := jsonb_set(draft_target,'{settingsByLayout,classico}',draft_target->'settingsByLayout'->(draft_target->>'layoutId'),true);
  END IF;
  IF published_target IS NOT NULL AND published_target->>'layoutId' NOT IN ('colecoes','classico') AND jsonb_typeof(published_target->'settingsByLayout'->(published_target->>'layoutId'))='object' AND NOT (coalesce(published_target->'settingsByLayout','{}'::jsonb) ? 'classico') THEN
   published_target := jsonb_set(published_target,'{settingsByLayout,classico}',published_target->'settingsByLayout'->(published_target->>'layoutId'),true);
  END IF;
  draft_target := public.normalize_storefront_theme(draft_target,row_before.sales_mode);
  IF published_target IS NOT NULL THEN
   published_target := public.normalize_storefront_theme(published_target,row_before.sales_mode);
  END IF;
  IF (draft_target - 'layoutId' - 'settingsByLayout') IS DISTINCT FROM (row_before.draft - 'layoutId' - 'settingsByLayout')
     OR (published_target - 'layoutId' - 'settingsByLayout') IS DISTINCT FROM (row_before.published - 'layoutId' - 'settingsByLayout') THEN
   RAISE EXCEPTION 'Layout cutover aborted: unrelated theme data would change';
  END IF;
  IF draft_target IS DISTINCT FROM row_before.draft OR published_target IS DISTINCT FROM row_before.published THEN
   UPDATE public.stores SET draft=draft_target,published=published_target,
      draft_revision=draft_revision+CASE WHEN draft_target IS DISTINCT FROM row_before.draft THEN 1 ELSE 0 END
    WHERE id=row_before.id RETURNING draft,published INTO row_after;
   IF row_after.draft IS DISTINCT FROM draft_target OR row_after.published IS DISTINCT FROM published_target THEN
    RAISE EXCEPTION 'Layout cutover aborted: unexpected trigger result';
   END IF;
  END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM public.stores WHERE coalesce(draft->>'layoutId','') NOT IN ('colecoes','classico') OR (published IS NOT NULL AND coalesce(published->>'layoutId','') NOT IN ('colecoes','classico'))) THEN
  RAISE EXCEPTION 'Layout cutover incomplete';
 END IF;
END $layout_cutover$;
