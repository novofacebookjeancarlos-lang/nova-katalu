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
DECLARE normalized jsonb; v2 jsonb;
BEGIN
 normalized := public.normalize_storefront_theme(
  jsonb_build_object('layoutId','vitrine2','settingsByLayout',jsonb_build_object(
   'vitrine2',jsonb_build_object(
    'heroDesktop','https://static.example/top.webp',
    'heroMobile','',
    'middleDesktop','https://static.example/mid.webp',
    'middleMobile','https://static.example/mid-mobile.webp',
    'bottomDesktop','https://static.example/bottom.webp',
    'bottomMobile','',
    'launchTitle','Compre na loja','launchSubtitle','Ofertas do dia',
    'sizeTitle','Tamanhos','categoryTitle','Compre por departamento',
    'collectionTitle','Nossas coleções','collectionLinkLabel','Ver coleção',
    'showSizePicker',false,'showCollectionTiles',true,
    'showCategoryRows',false,'showShippingBlock',true,'showFaqBlock',false,
    'desktopBanners',jsonb_build_array('https://static.example/legacy.webp')
  ))), 'storefront');
 v2:=normalized#>'{settingsByLayout,vitrine2}';
 IF v2->>'heroDesktop' IS DISTINCT FROM 'https://static.example/top.webp'
  OR v2->>'heroMobile' IS DISTINCT FROM ''
  OR v2->>'middleDesktop' IS DISTINCT FROM 'https://static.example/mid.webp'
  OR v2->>'middleMobile' IS DISTINCT FROM 'https://static.example/mid-mobile.webp'
  OR v2->>'bottomDesktop' IS DISTINCT FROM 'https://static.example/bottom.webp'
  OR v2->>'bottomMobile' IS DISTINCT FROM ''
  OR v2->>'launchTitle' IS DISTINCT FROM 'Compre na loja'
  OR v2->>'categoryTitle' IS DISTINCT FROM 'Compre por departamento'
  OR v2->>'collectionLinkLabel' IS DISTINCT FROM 'Ver coleção'
  OR v2->'showCategoryRows' IS DISTINCT FROM 'false'::jsonb
  OR v2->'showCollectionTiles' IS DISTINCT FROM 'true'::jsonb
  OR v2->'showFaqBlock' IS DISTINCT FROM 'false'::jsonb
  OR v2->'desktopBanners' IS DISTINCT FROM '["https://static.example/legacy.webp"]'::jsonb
 THEN RAISE EXCEPTION 'V2_PAGE_SECTION_SETTINGS_NOT_PERSISTED: %',v2; END IF;

 normalized := public.normalize_storefront_theme(
  jsonb_build_object('layoutId','classico','settingsByLayout',
    jsonb_build_object('classico',jsonb_build_object(
      'departmentTitle','Departamentos','productsTitle','Produtos',
      'middleBanner','https://static.example/classic.webp',
      'heroDesktop','https://static.example/should-not-pass.webp'))), 'storefront');
 IF normalized#>>'{settingsByLayout,classico,departmentTitle}' IS DISTINCT FROM 'Departamentos'
 OR normalized#>>'{settingsByLayout,classico,middleBanner}' IS DISTINCT FROM 'https://static.example/classic.webp'
 OR normalized#>'{settingsByLayout,classico,heroDesktop}' IS NOT NULL
 THEN RAISE EXCEPTION 'CLASSIC_LAYOUT_CORRUPTED'; END IF;

 normalized := public.normalize_storefront_theme(
  jsonb_build_object('layoutId','vitrine2','settingsByLayout',
   jsonb_build_object('vitrine2',jsonb_build_object('heroDesktop','javascript:invalid',
      'middleMobile','','showSizePicker','not-boolean'))), 'storefront');
 IF normalized#>'{settingsByLayout,vitrine2,heroDesktop}' IS NOT NULL
 OR normalized#>>'{settingsByLayout,vitrine2,middleMobile}' IS DISTINCT FROM ''
 OR normalized#>'{settingsByLayout,vitrine2,showSizePicker}' IS NOT NULL
 THEN RAISE EXCEPTION 'V2_INVALID_SETTINGS_ACCEPTED'; END IF;
END $verify$;

-- Only published V2 slots can be served to anonymous visitors.
CREATE OR REPLACE FUNCTION public.public_media_reference_allowed(p_store uuid, p_key text)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
 SELECT coalesce(
  p_key ~ ('^vitrina-media/'||p_store::text||'/(product|logo)/[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\.(jpg|png|webp|avif)$')
  AND EXISTS(
   SELECT 1
   FROM public.stores s
   CROSS JOIN LATERAL (SELECT commercial_private.rights(s.id) state) rights
   WHERE s.id=p_store AND s.suspended_at IS NULL AND s.published IS NOT NULL
     AND public.shop_available(s.id) AND (rights.state->>'allowed')::boolean IS TRUE
     AND EXISTS(
       SELECT 1
       FROM (
         SELECT s.published->>'logo' AS url
         UNION ALL SELECT s.published->>'banner'
         UNION ALL
           SELECT value FROM jsonb_array_elements_text(
             CASE WHEN jsonb_typeof(s.published->'banners')='array'
               THEN s.published->'banners' ELSE '[]'::jsonb END)
         UNION ALL
           SELECT CASE WHEN s.published->>'layoutId'='classico'
             THEN s.published#>>'{settingsByLayout,classico,middleBanner}' END
         UNION ALL
           SELECT CASE WHEN s.published->>'layoutId'='classico'
             THEN s.published#>>'{settingsByLayout,classico,bottomBanner}' END
         UNION ALL
           SELECT value FROM jsonb_array_elements_text(
             CASE WHEN s.published->>'layoutId'='vitrine2'
                AND jsonb_typeof(s.published#>'{settingsByLayout,vitrine2,desktopBanners}')='array'
               THEN s.published#>'{settingsByLayout,vitrine2,desktopBanners}'
               ELSE '[]'::jsonb END)
         UNION ALL
           SELECT value FROM jsonb_array_elements_text(
             CASE WHEN s.published->>'layoutId'='vitrine2'
                AND jsonb_typeof(s.published#>'{settingsByLayout,vitrine2,mobileBanners}')='array'
               THEN s.published#>'{settingsByLayout,vitrine2,mobileBanners}'
               ELSE '[]'::jsonb END)
         UNION ALL
           SELECT CASE WHEN s.published->>'layoutId'='vitrine2'
             THEN s.published#>>'{settingsByLayout,vitrine2,heroDesktop}' END
         UNION ALL
           SELECT CASE WHEN s.published->>'layoutId'='vitrine2'
             THEN s.published#>>'{settingsByLayout,vitrine2,heroMobile}' END
         UNION ALL
           SELECT CASE WHEN s.published->>'layoutId'='vitrine2'
             THEN s.published#>>'{settingsByLayout,vitrine2,middleDesktop}' END
         UNION ALL
           SELECT CASE WHEN s.published->>'layoutId'='vitrine2'
             THEN s.published#>>'{settingsByLayout,vitrine2,middleMobile}' END
         UNION ALL
           SELECT CASE WHEN s.published->>'layoutId'='vitrine2'
             THEN s.published#>>'{settingsByLayout,vitrine2,bottomDesktop}' END
         UNION ALL
           SELECT CASE WHEN s.published->>'layoutId'='vitrine2'
             THEN s.published#>>'{settingsByLayout,vitrine2,bottomMobile}' END
         UNION ALL
           SELECT unnest(commercial_private.public_product_photo_urls(
              s.id,p.id,(rights.state->'limits'->>'photos_per_product')::int))
           FROM public.products p WHERE p.store_id=s.id AND p.visible
         UNION ALL
           SELECT c.photo FROM public.categories c WHERE c.store_id=s.id
             AND EXISTS (SELECT 1 FROM public.products p WHERE p.store_id=s.id
               AND p.category_id=c.id AND p.visible)
       ) refs
       WHERE refs.url IS NOT NULL AND (
         regexp_replace(regexp_replace(refs.url,'^https://[^/?#]+',''),'%2f','/','gi')='/api/media?key='||p_key
         OR refs.url='https://img.kataluu.com.br/'||p_key
       )
     )
  ), false)
$function$;
