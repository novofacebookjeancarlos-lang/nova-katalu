-- Vitrine V2 only: desktop and mobile banner lists persist independently.
-- Existing layout columns/sections and public store data remain unchanged.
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
    end,
    'desktopBanners', case when id='vitrine2' and jsonb_typeof(value->id->'desktopBanners')='array' then
      (select coalesce(jsonb_agg(url order by first_pos),'[]'::jsonb)
       from (select url,min(pos) as first_pos from jsonb_array_elements_text(value->id->'desktopBanners') with ordinality as entries(url,pos)
         where url ~ '^https?://' and length(url)<=2048
         group by url order by first_pos limit 10) valid_desktop)
    end,
    'mobileBanners', case when id='vitrine2' and jsonb_typeof(value->id->'mobileBanners')='array' then
      (select coalesce(jsonb_agg(url order by first_pos),'[]'::jsonb)
       from (select url,min(pos) as first_pos from jsonb_array_elements_text(value->id->'mobileBanners') with ordinality as entries(url,pos)
         where url ~ '^https?://' and length(url)<=2048
         group by url order by first_pos limit 10) valid_mobile)
    end
 ))), '{}'::jsonb)
 from unnest(array['colecoes','classico','vitrine2']) as id
 where jsonb_typeof(value->id) = 'object'
$function$;

DO $verify$
DECLARE normalized jsonb;
BEGIN
 normalized:=public.normalize_storefront_theme(jsonb_build_object(
   'layoutId','vitrine2',
   'settingsByLayout',jsonb_build_object('vitrine2',jsonb_build_object(
      'columns',4,
      'desktopBanners',jsonb_build_array('https://static.example/desktop.webp'),
      'mobileBanners','[]'::jsonb
   ))
 ),'storefront');
 IF normalized#>'{settingsByLayout,vitrine2,desktopBanners}' IS DISTINCT FROM '["https://static.example/desktop.webp"]'::jsonb
    OR normalized#>'{settingsByLayout,vitrine2,mobileBanners}' IS DISTINCT FROM '[]'::jsonb
    OR normalized#>>'{settingsByLayout,vitrine2,columns}' IS DISTINCT FROM '4'
 THEN RAISE EXCEPTION 'VITRINE2_RESPONSIVE_BANNERS_PERSISTENCE_FAILED'; END IF;
END $verify$;
