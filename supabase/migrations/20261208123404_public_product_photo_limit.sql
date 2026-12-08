-- Enforce the commercial photo limit at public read boundaries; preserve private originals.
BEGIN;
SET LOCAL lock_timeout='5s';
-- Project only the entitled, distinct URLs, in deterministic cover/gallery/variant order.
-- No UPDATE/DELETE of product, variant, usage or storage data.
CREATE FUNCTION commercial_private.public_product_photo_urls(shop uuid,item uuid,photo_limit integer)
RETURNS text[] LANGUAGE sql STABLE SET search_path='' AS $photos$
 SELECT coalesce(array_agg(url ORDER BY priority,position),'{}'::text[])
 FROM (
 SELECT url,priority,position FROM (
  SELECT DISTINCT ON (url) url,priority,position FROM (
   SELECT a.url,0 AS priority,a.pos AS position
   FROM public.products p CROSS JOIN LATERAL unnest(p.photos) WITH ORDINALITY a(url,pos)
   WHERE p.store_id=shop AND p.id=item AND p.visible
   UNION ALL
   SELECT v.photo,1,row_number() OVER(ORDER BY v.label,v.id)
   FROM public.variants v JOIN public.products p ON p.id=v.product_id AND p.store_id=v.store_id
   WHERE v.store_id=shop AND v.product_id=item AND p.visible
  ) refs WHERE nullif(trim(url),'') IS NOT NULL
  ORDER BY url,priority,position
 ) distinct_refs
 ORDER BY priority,position LIMIT greatest(coalesce(photo_limit,0),0)
 ) selected
$photos$;

REVOKE ALL ON FUNCTION commercial_private.public_product_photo_urls(uuid,uuid,integer) FROM PUBLIC,anon,authenticated,service_role;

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
 'category',c.name,'description',p.description,'photos',array(select distinct_gallery.url from (select a.url,min(a.pos) pos from unnest(p.photos) with ordinality a(url,pos) where a.url=any(media.urls) group by a.url) distinct_gallery order by distinct_gallery.pos),
 'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'photo',case when v.photo=any(media.urls) then v.photo else null end,'attributes',v.attributes,'stock',v.stock)
   || case when flags.show_price then jsonb_build_object('price_cents',v.price_cents) else '{}'::jsonb end order by v.label,v.id)
 from public.variants v where v.store_id=s.id and v.product_id=p.id),'[]'::jsonb))
   || case when flags.show_price then jsonb_build_object('price_cents',p.price_cents,'sale_price_cents',p.sale_price_cents) else '{}'::jsonb end order by p.name,p.id)
 from public.products p left join public.categories c on c.store_id=p.store_id and c.id=p.category_id
 cross join lateral (select commercial_private.public_product_photo_urls(s.id,p.id,(rights.state->'limits'->>'photos_per_product')::int) urls) media
 where p.store_id=s.id and p.visible),'[]'::jsonb))
 from public.stores s
 cross join lateral (select commercial_private.rights(s.id) state) rights
 cross join lateral (select public.normalize_storefront_theme(s.published,s.sales_mode) as theme) cfg
 cross join lateral (select cfg.theme#>'{settings,showPrice}' = 'true'::jsonb as show_price) flags
 where s.slug=shop_slug and public.shop_available(s.id) and (rights.state->>'allowed')::boolean is true
$function$;

CREATE OR REPLACE FUNCTION public.public_media_reference_allowed(p_store uuid, p_key text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT coalesce(p_key ~ ('^vitrina-media/'||p_store::text||'/(product|logo)/[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\.(jpg|png|webp|avif)$')
 AND EXISTS(
  SELECT 1 FROM public.stores s
  CROSS JOIN LATERAL (SELECT commercial_private.rights(s.id) state) rights
  WHERE s.id=p_store AND s.suspended_at IS NULL AND s.published IS NOT NULL AND public.shop_available(s.id) AND (rights.state->>'allowed')::boolean IS TRUE
    AND EXISTS(
      SELECT 1 FROM (
        SELECT s.published->>'logo' AS url
        UNION ALL SELECT s.published->>'banner'
        UNION ALL SELECT value FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(s.published->'banners')='array' THEN s.published->'banners' ELSE '[]'::jsonb END)
        UNION ALL SELECT unnest(commercial_private.public_product_photo_urls(s.id,p.id,(rights.state->'limits'->>'photos_per_product')::int)) FROM public.products p WHERE p.store_id=s.id AND p.visible
        UNION ALL SELECT c.photo FROM public.categories c WHERE c.store_id=s.id AND EXISTS(SELECT 1 FROM public.products p WHERE p.store_id=s.id AND p.category_id=c.id AND p.visible)
      ) refs
      WHERE refs.url IS NOT NULL AND (
       regexp_replace(regexp_replace(refs.url,'^https://[^/?#]+',''),'%2f','/','gi')='/api/media?key='||p_key
       OR refs.url='https://img.kataluu.com.br/'||p_key
      )
    )
 ),false)
$function$;

CREATE OR REPLACE FUNCTION public.google_feed_source(shop uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare config jsonb; result jsonb; n integer; p_count integer; photo_limit integer;
begin
 config:=public.google_feed_access(shop);
 if config is null or not coalesce((config->>'allowed')::boolean,false) then raise exception 'FEED_ACCESS'; end if;
 if config->>'host' is distinct from config->>'verifiedHost' then raise exception 'FEED_HOST'; end if;
 photo_limit:=(commercial_private.rights(shop)->'limits'->>'photos_per_product')::int;
 select count(*) into p_count from public.products where store_id=shop and visible;
 select count(*) into n from public.variants v join public.products p on p.id=v.product_id and p.store_id=v.store_id where v.store_id=shop and p.visible;
 if p_count>500 or n>5000 then raise exception 'FEED_LIMIT'; end if;
 select jsonb_build_object('access',config,'slug',s.slug,'name',coalesce(s.published->>'name',s.slug),
  'settings',coalesce(s.published->'settings','{}'::jsonb),
  'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'description',p.description,'price_cents',p.price_cents,'sale_price_cents',p.sale_price_cents,'photos',array(select a.url from unnest(media.urls) with ordinality a(url,pos) where a.url=any(p.photos) order by a.pos),
    'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'stock',v.stock,'price_cents',v.price_cents,'photo',case when v.photo=any(media.urls) then v.photo else null end,'attributes',v.attributes,'meta',
    case when m.variant_id is not null then to_jsonb(m)-'store_id'-'variant_id' else null end) order by v.id)
    from public.variants v left join public.google_feed_variant_meta m on m.variant_id=v.id and m.store_id=v.store_id
    where v.store_id=shop and v.product_id=p.id),'[]'::jsonb)) order by p.id)
    from public.products p cross join lateral (select commercial_private.public_product_photo_urls(shop,p.id,photo_limit) urls) media where p.store_id=shop and p.visible),'[]'::jsonb))
 into result from public.stores s where s.id=shop;
 return result;
end $function$;

REVOKE ALL ON FUNCTION public.public_catalog(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.public_catalog(text) TO anon,authenticated;
REVOKE ALL ON FUNCTION public.public_media_reference_allowed(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.public_media_reference_allowed(uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.google_feed_source(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.google_feed_source(uuid) TO service_role;
COMMIT;
