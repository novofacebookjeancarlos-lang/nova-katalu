-- Mission 01 candidate. Additive, no update/delete of existing catalog rows.
-- Old RPC and URLs remain available; new RPC is service-role only.
SET LOCAL lock_timeout='5s';

CREATE FUNCTION commercial_private.media_lookup_key(value text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path='' AS $fn$
 SELECT CASE WHEN normalized LIKE '/api/media?key=%'
  THEN substring(normalized from length('/api/media?key=')+1)
  WHEN value LIKE 'https://img.kataluu.com.br/vitrina-media/%'
  THEN substring(value from length('https://img.kataluu.com.br/')+1)
  END
 FROM (SELECT regexp_replace(regexp_replace(value,'^https://[^/?#]+',''),'%2f','/','gi') normalized) n
$fn$;
CREATE FUNCTION commercial_private.media_lookup_keys(urls text[])
RETURNS text[] LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path='' AS $fn$
 SELECT coalesce(array_agg(key) FILTER(WHERE key IS NOT NULL),'{}'::text[])
 FROM (SELECT commercial_private.media_lookup_key(u) AS key FROM unnest(urls) u) q
$fn$;
REVOKE ALL ON FUNCTION commercial_private.media_lookup_key(text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION commercial_private.media_lookup_keys(text[]) FROM PUBLIC,anon,authenticated,service_role;

-- Index original live rows; no second mutable publication registry or rebuild.
CREATE INDEX IF NOT EXISTS media_lookup_product_gallery_idx ON public.products
 USING gin (commercial_private.media_lookup_keys(photos)) WITH (fastupdate=off) WHERE visible;
CREATE INDEX IF NOT EXISTS media_lookup_variant_key_idx ON public.variants
 (store_id,commercial_private.media_lookup_key(photo),product_id) WHERE photo IS NOT NULL;
CREATE INDEX IF NOT EXISTS media_lookup_category_key_idx ON public.categories
 (store_id,commercial_private.media_lookup_key(photo),id) WHERE photo IS NOT NULL;
CREATE INDEX IF NOT EXISTS media_lookup_visible_category_idx ON public.products
 (store_id,category_id) WHERE visible;

-- Resolve only products actually referencing this object. Reuse the exact
-- current distinct gallery/variant priority and commercial photo projection.
CREATE FUNCTION commercial_private.media_candidate_products(shop uuid,object_key text)
RETURNS TABLE(product_id uuid) LANGUAGE sql STABLE SET search_path='' AS $fn$
 -- Key already embeds tenant UUID; filter the tenant again after the
 -- GIN lookup so a shop-only index scan cannot replace the selective probe.
 WITH gallery_hits AS MATERIALIZED (
  SELECT p.store_id,p.id FROM public.products p WHERE p.visible
   AND commercial_private.media_lookup_keys(p.photos) @> ARRAY[object_key]
 )
 SELECT p.id FROM gallery_hits p WHERE p.store_id=shop
 UNION
 SELECT v.product_id FROM public.variants v JOIN public.products p
  ON p.store_id=v.store_id AND p.id=v.product_id
 WHERE v.store_id=shop AND v.photo IS NOT NULL AND p.visible
  AND commercial_private.media_lookup_key(v.photo)=object_key
$fn$;
REVOKE ALL ON FUNCTION commercial_private.media_candidate_products(uuid,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.public_media_reference_allowed_indexed(p_store uuid,p_key text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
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
             CASE WHEN published_theme->>'layoutId'='vitrine2'
                AND jsonb_typeof(published_theme#>'{settingsByLayout,vitrine2,desktopBanners}')='array'
               THEN published_theme#>'{settingsByLayout,vitrine2,desktopBanners}'
               ELSE '[]'::jsonb END)
         UNION ALL
           SELECT value FROM jsonb_array_elements_text(
             CASE WHEN published_theme->>'layoutId'='vitrine2'
                AND jsonb_typeof(published_theme#>'{settingsByLayout,vitrine2,mobileBanners}')='array'
               THEN published_theme#>'{settingsByLayout,vitrine2,mobileBanners}'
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
END $fn$;
REVOKE ALL ON FUNCTION public.public_media_reference_allowed_indexed(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.public_media_reference_allowed_indexed(uuid,text) TO service_role;
