BEGIN;
-- Preserve each layout's main banners, separately for desktop and mobile.
-- Public authorization continues to consider only the published active layout,
-- and all existing ownership, suspension, entitlement and key checks are retained.
CREATE OR REPLACE FUNCTION public.normalize_storefront_layout_options(value jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_object_agg(id, jsonb_strip_nulls(jsonb_build_object(
    'builder', public.normalize_storefront_builder(value->id->'builder', id),
    'columns', case when value->id->>'columns' ~ '^[1-6]$' then least(5,(value->id->>'columns')::int) end,
    'showRelated', value->id->'showRelated' is distinct from 'false'::jsonb,
    'sections', case when jsonb_typeof(value->id->'sections') = 'array' then
      (select coalesce(jsonb_agg(name order by first_position), '[]'::jsonb)
       from (select name,min(pos) as first_position
         from jsonb_array_elements_text(value->id->'sections') with ordinality as items(name,pos)
         where name in ('banner','categories','products') group by name) distinct_sections)
    end,
    'desktopBanners', case when jsonb_typeof(value->id->'desktopBanners')='array' then
      (select coalesce(jsonb_agg(url order by first_pos),'[]'::jsonb)
       from (select url,min(pos) as first_pos from jsonb_array_elements_text(value->id->'desktopBanners') with ordinality as entries(url,pos)
         where url ~ '^https?://' and length(url)<=2048
         group by url order by first_pos limit 10) valid_desktop)
    end,
    'mobileBanners', case when jsonb_typeof(value->id->'mobileBanners')='array' then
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
             CASE WHEN s.published->>'layoutId' IN ('classico','colecoes','vitrine2')
                AND jsonb_typeof((s.published->'settingsByLayout'->(s.published->>'layoutId')->'desktopBanners'))='array'
               THEN (s.published->'settingsByLayout'->(s.published->>'layoutId')->'desktopBanners')
               ELSE '[]'::jsonb END)
         UNION ALL
           SELECT value FROM jsonb_array_elements_text(
             CASE WHEN s.published->>'layoutId' IN ('classico','colecoes','vitrine2')
                AND jsonb_typeof((s.published->'settingsByLayout'->(s.published->>'layoutId')->'mobileBanners'))='array'
               THEN (s.published->'settingsByLayout'->(s.published->>'layoutId')->'mobileBanners')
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

CREATE OR REPLACE FUNCTION public.public_media_reference_allowed_indexed(p_store uuid, p_key text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE published_theme jsonb; rights jsonb; photo_limit integer;
BEGIN
 IF p_store IS NULL OR p_key IS NULL OR p_key !~ ('^vitrina-media/'||p_store::text||
  '/(product|logo)/[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}[.](jpg|png|webp|avif)$')
 THEN RETURN false; END IF;
 SELECT published INTO published_theme FROM public.stores WHERE id=p_store AND suspended_at IS NULL AND published IS NOT NULL;
 IF NOT FOUND THEN RETURN false; END IF;
 -- shop_available calls store_access_allowed, which reads the same rights.
 -- Both publicAllowed and allowed must remain true; evaluate rights once.
 rights:=commercial_private.rights(p_store);
 IF (rights->>'publicAllowed')::boolean IS DISTINCT FROM true OR (rights->>'allowed')::boolean IS DISTINCT FROM true
 THEN RETURN false; END IF;
 photo_limit:=(rights->'limits'->>'photos_per_product')::integer;
 IF EXISTS(SELECT 1 FROM (
         SELECT published_theme->>'logo' AS url
         UNION ALL SELECT published_theme->>'banner'
         UNION ALL
           SELECT value FROM jsonb_array_elements_text(
             CASE WHEN jsonb_typeof(published_theme->'banners')='array'
               THEN published_theme->'banners' ELSE '[]'::jsonb END)
         UNION ALL
           SELECT CASE WHEN published_theme->>'layoutId'='classico'
             THEN published_theme#>>'{settingsByLayout,classico,middleBanner}' END
         UNION ALL
           SELECT CASE WHEN published_theme->>'layoutId'='classico'
             THEN published_theme#>>'{settingsByLayout,classico,bottomBanner}' END
         UNION ALL
           SELECT value FROM jsonb_array_elements_text(
             CASE WHEN published_theme->>'layoutId' IN ('classico','colecoes','vitrine2')
                AND jsonb_typeof((published_theme->'settingsByLayout'->(published_theme->>'layoutId')->'desktopBanners'))='array'
               THEN (published_theme->'settingsByLayout'->(published_theme->>'layoutId')->'desktopBanners')
               ELSE '[]'::jsonb END)
         UNION ALL
           SELECT value FROM jsonb_array_elements_text(
             CASE WHEN published_theme->>'layoutId' IN ('classico','colecoes','vitrine2')
                AND jsonb_typeof((published_theme->'settingsByLayout'->(published_theme->>'layoutId')->'mobileBanners'))='array'
               THEN (published_theme->'settingsByLayout'->(published_theme->>'layoutId')->'mobileBanners')
               ELSE '[]'::jsonb END)
         UNION ALL
           SELECT CASE WHEN published_theme->>'layoutId'='vitrine2'
             THEN published_theme#>>'{settingsByLayout,vitrine2,heroDesktop}' END
         UNION ALL
           SELECT CASE WHEN published_theme->>'layoutId'='vitrine2'
             THEN published_theme#>>'{settingsByLayout,vitrine2,heroMobile}' END
         UNION ALL
           SELECT CASE WHEN published_theme->>'layoutId'='vitrine2'
             THEN published_theme#>>'{settingsByLayout,vitrine2,middleDesktop}' END
         UNION ALL
           SELECT CASE WHEN published_theme->>'layoutId'='vitrine2'
             THEN published_theme#>>'{settingsByLayout,vitrine2,middleMobile}' END
         UNION ALL
           SELECT CASE WHEN published_theme->>'layoutId'='vitrine2'
             THEN published_theme#>>'{settingsByLayout,vitrine2,bottomDesktop}' END
         UNION ALL
           SELECT CASE WHEN published_theme->>'layoutId'='vitrine2'
             THEN published_theme#>>'{settingsByLayout,vitrine2,bottomMobile}' END
 ) refs WHERE commercial_private.media_lookup_key(refs.url)=p_key) THEN RETURN true; END IF;
 IF EXISTS(SELECT 1 FROM public.categories c WHERE c.store_id=p_store AND c.photo IS NOT NULL
  AND commercial_private.media_lookup_key(c.photo)=p_key
  AND EXISTS(SELECT 1 FROM public.products p WHERE p.store_id=p_store AND p.category_id=c.id AND p.visible))
 THEN RETURN true; END IF;
 RETURN EXISTS(
  SELECT 1 FROM commercial_private.media_candidate_products(p_store,p_key) c
  WHERE commercial_private.media_lookup_keys(commercial_private.public_product_photo_urls(
     p_store,c.product_id,photo_limit)) @> ARRAY[p_key]
 );
END $function$;
DO $verify$ DECLARE normalized jsonb; BEGIN
 normalized:=public.normalize_storefront_layout_options('{"classico":{"desktopBanners":["https://example.test/desktop.webp"],"mobileBanners":[]},"colecoes":{"desktopBanners":["https://example.test/colecoes.webp"]},"vitrine2":{"heroMobile":""}}'::jsonb);
 IF normalized#>'{classico,desktopBanners}' IS DISTINCT FROM '["https://example.test/desktop.webp"]'::jsonb
 OR normalized#>'{classico,mobileBanners}' IS DISTINCT FROM '[]'::jsonb
 OR normalized#>'{colecoes,desktopBanners}' IS DISTINCT FROM '["https://example.test/colecoes.webp"]'::jsonb
 OR normalized#>>'{vitrine2,heroMobile}' IS DISTINCT FROM '' THEN RAISE EXCEPTION 'LAYOUT_BANNER_ROUNDTRIP_FAILED'; END IF;
END $verify$;
NOTIFY pgrst,'reload schema';
COMMIT;
