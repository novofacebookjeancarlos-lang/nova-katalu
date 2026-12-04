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
  
  'layoutId', case when value->>'layoutId' in ('geral','colecoes','fitness','sneakers','rituais','classico')
    then value->>'layoutId' else 'geral' end,
  'name', left(value->>'name',120), 'segment', left(value->>'segment',180), 'headline', left(value->>'headline',100),
  'logo', case when value->>'logo' ~ '^https?://' then value->>'logo' end,
  'banner', case when value->>'banner' ~ '^https?://' then value->>'banner' end,
  'accent', case when value->>'accent' ~ '^#[[:xdigit:]]{6}$' then value->>'accent' end,
  'font', case when value->>'font' in ('moderno','editorial','classico') then value->>'font' end,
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
   'originPostalCode', case when value#>>'{settings,originPostalCode}' ~ '^[0-9]{8}(value#>>'{settings,announcement}',100),
   'addLabel', left(value#>>'{settings,addLabel}',40)
  )
 ))
$function$
 then value#>>'{settings,originPostalCode}' end,
   'announcement', left(value#>>'{settings,announcement}',100),
   'addLabel', left(value#>>'{settings,addLabel}',40)
  )
 ))
$function$
;
do $$ begin
 if public.normalize_storefront_theme('{"settings":{"allowPickup":true,"originPostalCode":"01001000"}}'::jsonb,'storefront') #>> '{settings,allowPickup}' is distinct from 'true'
 or public.normalize_storefront_theme('{"settings":{"allowPickup":false,"originPostalCode":"01001000"}}'::jsonb,'storefront') #>> '{settings,originPostalCode}' is distinct from '01001000'
 or public.normalize_storefront_theme('{"settings":{"allowPickup":"true","originPostalCode":"invalid"}}'::jsonb,'storefront') #>> '{settings,allowPickup}' is not null
 or public.normalize_storefront_theme('{"settings":{"originPostalCode":"invalid"}}'::jsonb,'storefront') #>> '{settings,originPostalCode}' is not null then
 raise exception 'Checkout delivery settings normalization failed';
 end if;
end $$;
