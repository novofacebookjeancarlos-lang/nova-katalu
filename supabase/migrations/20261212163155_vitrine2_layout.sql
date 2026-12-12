DO $guard$ BEGIN
IF md5(pg_get_functiondef('public.normalize_storefront_theme(jsonb,text)'::regprocedure)) <> 'f95b1c363c2b05f6e9875d6a0f97473e' OR md5(pg_get_functiondef('public.normalize_storefront_layout_options(jsonb)'::regprocedure)) <> '3a6deb65acc0e0ce56c3ee3a7ad89526' THEN RAISE EXCEPTION 'SCHEMA_CHANGED'; END IF; END $guard$;
-- Add Vitrine V2 to both layout allowlists without rewriting any store.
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
 from unnest(array['colecoes','classico','vitrine2']) as id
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

  'layoutId', case when value->>'layoutId' in ('colecoes','classico','vitrine2')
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

DO $verify$ DECLARE k text; x jsonb; BEGIN FOREACH k IN ARRAY array['classico','colecoes','vitrine2'] LOOP x:=public.normalize_storefront_theme(jsonb_build_object('layoutId',k,'settingsByLayout',jsonb_build_object(k,jsonb_build_object('columns',4))),'storefront'); IF x->>'layoutId' IS DISTINCT FROM k OR x#>>array['settingsByLayout',k,'columns'] IS DISTINCT FROM '4' THEN RAISE EXCEPTION 'LAYOUT_ROUNDTRIP_FAILED'; END IF; END LOOP;END $verify$;