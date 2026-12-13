-- Persist all Vitrine V2 header controls, preserving old settings and layout boundaries.
-- Vitrine V2 only: stable six banner slots and complete per-section controls.
-- Keep existing classic and generic layout data and legacy V2 banner arrays intact.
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
    end,
    'heroDesktop', case when id='vitrine2' and (value->id->>'heroDesktop' = '' OR (value->id->>'heroDesktop' ~ '^https?://' AND length(value->id->>'heroDesktop')<=2048)) THEN value->id->>'heroDesktop' END,
    'heroMobile', case when id='vitrine2' and (value->id->>'heroMobile' = '' OR (value->id->>'heroMobile' ~ '^https?://' AND length(value->id->>'heroMobile')<=2048)) THEN value->id->>'heroMobile' END,
    'middleDesktop', case when id='vitrine2' and (value->id->>'middleDesktop' = '' OR (value->id->>'middleDesktop' ~ '^https?://' AND length(value->id->>'middleDesktop')<=2048)) THEN value->id->>'middleDesktop' END,
    'middleMobile', case when id='vitrine2' and (value->id->>'middleMobile' = '' OR (value->id->>'middleMobile' ~ '^https?://' AND length(value->id->>'middleMobile')<=2048)) THEN value->id->>'middleMobile' END,
    'bottomDesktop', case when id='vitrine2' and (value->id->>'bottomDesktop' = '' OR (value->id->>'bottomDesktop' ~ '^https?://' AND length(value->id->>'bottomDesktop')<=2048)) THEN value->id->>'bottomDesktop' END,
    'bottomMobile', case when id='vitrine2' and (value->id->>'bottomMobile' = '' OR (value->id->>'bottomMobile' ~ '^https?://' AND length(value->id->>'bottomMobile')<=2048)) THEN value->id->>'bottomMobile' END,
    'v2FeaturedCoupon', case when id='vitrine2' and (value->id->>'v2FeaturedCoupon' = '' or value->id->>'v2FeaturedCoupon' ~ '^[A-Z0-9_-]{3,32}$') then value->id->>'v2FeaturedCoupon' end,
    'v2TopMessage', case when id='vitrine2' and jsonb_typeof(value->id->'v2TopMessage')='string' and length(value->id->>'v2TopMessage')<=140 then value->id->>'v2TopMessage' end,
    'v2TopBackground', case when id='vitrine2' and value->id->>'v2TopBackground' ~ '^#[0-9a-fA-F]{6}$' then value->id->>'v2TopBackground' end,
    'v2HeaderBackground', case when id='vitrine2' and value->id->>'v2HeaderBackground' ~ '^#[0-9a-fA-F]{6}$' then value->id->>'v2HeaderBackground' end,
    'v2HeaderAccent', case when id='vitrine2' and value->id->>'v2HeaderAccent' ~ '^#[0-9a-fA-F]{6}$' then value->id->>'v2HeaderAccent' end,
    'v2DispatchMessage', case when id='vitrine2' and jsonb_typeof(value->id->'v2DispatchMessage')='string' and length(value->id->>'v2DispatchMessage')<=70 then value->id->>'v2DispatchMessage' end,
    'v2ShowDispatch', case when id='vitrine2' and jsonb_typeof(value->id->'v2ShowDispatch')='boolean' then value->id->'v2ShowDispatch' end,
    'v2ShowPickup', case when id='vitrine2' and jsonb_typeof(value->id->'v2ShowPickup')='boolean' then value->id->'v2ShowPickup' end,
    'v2ShowPayment', case when id='vitrine2' and jsonb_typeof(value->id->'v2ShowPayment')='boolean' then value->id->'v2ShowPayment' end,
    'v2ShowReturns', case when id='vitrine2' and jsonb_typeof(value->id->'v2ShowReturns')='boolean' then value->id->'v2ShowReturns' end,
    'launchTitle', case when id='vitrine2' and jsonb_typeof(value->id->'launchTitle')='string' then left(value->id->>'launchTitle',80) end,
    'launchSubtitle', case when id='vitrine2' and jsonb_typeof(value->id->'launchSubtitle')='string' then left(value->id->>'launchSubtitle',140) end,
    'sizeTitle', case when id='vitrine2' and jsonb_typeof(value->id->'sizeTitle')='string' then left(value->id->>'sizeTitle',80) end,
    'categoryTitle', case when id='vitrine2' and jsonb_typeof(value->id->'categoryTitle')='string' then left(value->id->>'categoryTitle',80) end,
    'collectionTitle', case when id='vitrine2' and jsonb_typeof(value->id->'collectionTitle')='string' then left(value->id->>'collectionTitle',80) end,
    'collectionLinkLabel', case when id='vitrine2' and jsonb_typeof(value->id->'collectionLinkLabel')='string' then left(value->id->>'collectionLinkLabel',40) end,
    'showSizePicker', case when id='vitrine2' and jsonb_typeof(value->id->'showSizePicker')='boolean' then value->id->'showSizePicker' end,
    'showCollectionTiles', case when id='vitrine2' and jsonb_typeof(value->id->'showCollectionTiles')='boolean' then value->id->'showCollectionTiles' end,
    'showCategoryRows', case when id='vitrine2' and jsonb_typeof(value->id->'showCategoryRows')='boolean' then value->id->'showCategoryRows' end,
    'showShippingBlock', case when id='vitrine2' and jsonb_typeof(value->id->'showShippingBlock')='boolean' then value->id->'showShippingBlock' end,
    'showFaqBlock', case when id='vitrine2' and jsonb_typeof(value->id->'showFaqBlock')='boolean' then value->id->'showFaqBlock' end,
    'departmentTitle', case when id='classico' and jsonb_typeof(value->id->'departmentTitle')='string' then left(value->id->>'departmentTitle',80) end,
    'productsTitle', case when id='classico' and jsonb_typeof(value->id->'productsTitle')='string' then left(value->id->>'productsTitle',80) end,
    'middleBanner', case when id='classico' and value->id->>'middleBanner' ~ '^https?://' and length(value->id->>'middleBanner')<=2048 then value->id->>'middleBanner' end,
    'bottomBanner', case when id='classico' and value->id->>'bottomBanner' ~ '^https?://' and length(value->id->>'bottomBanner')<=2048 then value->id->>'bottomBanner' end
 ))), '{}'::jsonb)
 from unnest(array['colecoes','classico','vitrine2']) as id
 where jsonb_typeof(value->id) = 'object'
$function$;

DO $verify$
DECLARE normalized jsonb; bad jsonb;
BEGIN
 normalized := public.normalize_storefront_theme(jsonb_build_object('layoutId','vitrine2','settingsByLayout',jsonb_build_object('vitrine2','{"v2FeaturedCoupon":"PROMO10","v2TopMessage":"Nova temporada","v2TopBackground":"#191b20","v2HeaderBackground":"#2d3139","v2HeaderAccent":"#00df8b","v2DispatchMessage":"Postagem em 24 horas","v2ShowDispatch":true,"v2ShowPickup":false,"v2ShowPayment":true,"v2ShowReturns":false}'::jsonb)),'storefront')#>'{settingsByLayout,vitrine2}';
 IF normalized->'v2FeaturedCoupon' IS DISTINCT FROM '"PROMO10"'::jsonb
 OR normalized->'v2TopMessage' IS DISTINCT FROM '"Nova temporada"'::jsonb
 OR normalized->'v2TopBackground' IS DISTINCT FROM '"#191b20"'::jsonb
 OR normalized->'v2HeaderBackground' IS DISTINCT FROM '"#2d3139"'::jsonb
 OR normalized->'v2HeaderAccent' IS DISTINCT FROM '"#00df8b"'::jsonb
 OR normalized->'v2DispatchMessage' IS DISTINCT FROM '"Postagem em 24 horas"'::jsonb
 OR normalized->'v2ShowDispatch' IS DISTINCT FROM 'true'::jsonb
 OR normalized->'v2ShowPickup' IS DISTINCT FROM 'false'::jsonb
 OR normalized->'v2ShowPayment' IS DISTINCT FROM 'true'::jsonb
 OR normalized->'v2ShowReturns' IS DISTINCT FROM 'false'::jsonb THEN RAISE EXCEPTION 'V2_HEADER_CONTROLS_NOT_PERSISTED: %',normalized; END IF;
 bad := public.normalize_storefront_layout_options('{"vitrine2":{"v2HeaderAccent":"invalid","v2ShowPayment":"yes","v2FeaturedCoupon":"invalid code","v2TopMessage":23},"classico":{"v2TopMessage":"ignore"}}'::jsonb);
 IF bad#>'{vitrine2,v2HeaderAccent}' IS NOT NULL OR bad#>'{vitrine2,v2ShowPayment}' IS NOT NULL OR bad#>'{vitrine2,v2FeaturedCoupon}' IS NOT NULL OR bad#>'{vitrine2,v2TopMessage}' IS NOT NULL OR bad#>'{classico,v2TopMessage}' IS NOT NULL THEN RAISE EXCEPTION 'V2_HEADER_INVALID_CONTROLS_ACCEPTED: %',bad; END IF;
END $verify$;
