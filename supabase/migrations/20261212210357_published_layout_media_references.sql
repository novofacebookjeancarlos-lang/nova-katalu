-- Authorize only image references published by the selected storefront layout.
-- Owner-only previews still use the existing authenticated owner-session check.
-- Do not change commerce gates, object ownership, RLS or media caching.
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
