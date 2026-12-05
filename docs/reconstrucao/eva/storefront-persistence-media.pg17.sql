BEGIN;
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION public.normalize_storefront_layout_options(value jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_object_agg(id, jsonb_strip_nulls(jsonb_build_object(
    'columns', case when value->id->>'columns' ~ '^[1-6],
    'showRelated', value->id->'showRelated' is distinct from 'false'::jsonb,
    'sections', case when jsonb_typeof(value->id->'sections') = 'array' then
      (select coalesce(jsonb_agg(name order by first_position), '[]'::jsonb)
       from (select name,min(pos) as first_position
         from jsonb_array_elements_text(value->id->'sections') with ordinality as items(name,pos)
         where name in ('banner','categories','products') group by name) distinct_sections)
    end
 ))), '{}'::jsonb)
 from unnest(array['geral','colecoes','fitness','sneakers','rituais','classico']) as id
 where jsonb_typeof(value->id) = 'object'
$function$
 then least(5,(value->id->>'columns')::int) end,
    'showRelated', value->id->'showRelated' is distinct from 'false'::jsonb,
    'sections', case when jsonb_typeof(value->id->'sections') = 'array' then
      (select coalesce(jsonb_agg(name order by first_position), '[]'::jsonb)
       from (select name,min(pos) as first_position
         from jsonb_array_elements_text(value->id->'sections') with ordinality as items(name,pos)
         where name in ('banner','categories','products') group by name) distinct_sections)
    end
 ))), '{}'::jsonb)
 from unnest(array['geral','colecoes','fitness','sneakers','rituais','classico']) as id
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
  
  'layoutId', case when value->>'layoutId' in ('geral','colecoes','fitness','sneakers','rituais','classico')
    then value->>'layoutId' else 'geral' end,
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
   'installments',case when value#>>'{settings,installments}' ~ '^([1-9]|1[0-9]|2[0-4])
  )
 ))
$function$
 then (value#>>'{settings,installments}')::integer end,
   'pixPercent',case when value#>>'{settings,pixPercent}' ~ '^[0-9]{1,2}(\.[0-9]{1,4})?
  )
 ))
$function$
 and (value#>>'{settings,pixPercent}')::numeric between 0 and 50 then (value#>>'{settings,pixPercent}')::numeric end
  )
 ))
$function$;

CREATE OR REPLACE FUNCTION public.public_catalog(shop_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('id',s.id,'slug',s.slug,'sales_mode',s.sales_mode,'theme',cfg.theme,
 'google_site_verification',s.google_site_verification,
 'categoryPhotos',coalesce((select jsonb_object_agg(c.name,c.photo) from public.categories c where c.store_id=s.id and c.photo is not null and exists(select 1 from public.products p where p.store_id=s.id and p.category_id=c.id and p.visible)),'{}'::jsonb),
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,
 'category',c.name,'description',p.description,'photos',p.photos,
 'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'photo',v.photo,'attributes',v.attributes,'stock',v.stock)
   || case when flags.show_price then jsonb_build_object('price_cents',v.price_cents) else '{}'::jsonb end order by v.label,v.id)
 from public.variants v where v.store_id=s.id and v.product_id=p.id),'[]'::jsonb))
   || case when flags.show_price then jsonb_build_object('price_cents',p.price_cents,'sale_price_cents',p.sale_price_cents) else '{}'::jsonb end order by p.name,p.id)
 from public.products p left join public.categories c on c.store_id=p.store_id and c.id=p.category_id
 where p.store_id=s.id and p.visible),'[]'::jsonb))
 from public.stores s
 cross join lateral (select public.normalize_storefront_theme(s.published,s.sales_mode) as theme) cfg
 cross join lateral (select cfg.theme#>'{settings,showPrice}' = 'true'::jsonb as show_price) flags
 where s.slug=shop_slug and public.shop_available(s.id)
$function$;

-- Restrict authorization to exact designated media fields of an available store.
-- Same tenant key, published theme, visible product/variant or visible category.
CREATE OR REPLACE FUNCTION public.public_media_reference_allowed(p_store uuid,p_key text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $media$
 SELECT coalesce(p_key ~ ('^vitrina-media/'||p_store::text||'/(product|logo)/[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\.(jpg|png|webp|avif)$')
 AND EXISTS(
  SELECT 1 FROM public.stores s
  WHERE s.id=p_store AND s.suspended_at IS NULL AND s.published IS NOT NULL AND public.shop_available(s.id)
    AND EXISTS(
      SELECT 1 FROM (
        SELECT s.published->>'logo' AS url
        UNION ALL SELECT s.published->>'banner'
        UNION ALL SELECT value FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(s.published->'banners')='array' THEN s.published->'banners' ELSE '[]'::jsonb END)
        UNION ALL SELECT unnest(p.photos) FROM public.products p WHERE p.store_id=s.id AND p.visible
        UNION ALL SELECT v.photo FROM public.variants v JOIN public.products p ON p.id=v.product_id AND p.store_id=v.store_id WHERE p.store_id=s.id AND p.visible
        UNION ALL SELECT c.photo FROM public.categories c WHERE c.store_id=s.id AND EXISTS(SELECT 1 FROM public.products p WHERE p.store_id=s.id AND p.category_id=c.id AND p.visible)
      ) refs
      WHERE refs.url IS NOT NULL AND (
       regexp_replace(regexp_replace(refs.url,'^https://[^/?#]+',''),'%2f','/','gi')='/api/media?key='||p_key
       OR refs.url='https://img.kataluu.com.br/'||p_key
      )
    )
 ),false)
$media$;
REVOKE ALL ON FUNCTION public.public_media_reference_allowed(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.public_media_reference_allowed(uuid,text) TO service_role;

COMMIT;
