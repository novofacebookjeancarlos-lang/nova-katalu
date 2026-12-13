-- Vitrine V2 launches: an explicit per-product choice. No automatic enrollment.
ALTER TABLE public.products
  ADD COLUMN featured_launch boolean NOT NULL DEFAULT false;

-- Atomic adapter around the existing canonical commercial/stock-authorized writer.
-- The existing functions and grants remain intact for other callers.
CREATE FUNCTION public.save_catalog_product_with_launch(
 shop uuid, product uuid, category uuid,
 product_name text, product_description text, product_price integer,
 photo_urls text[], options jsonb,
 product_sku text, product_barcode text,
 promotional_price integer, product_cost integer,
 measures jsonb, featured_launch boolean
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
 IF featured_launch IS NULL THEN
   RAISE EXCEPTION 'FEATURED_LAUNCH_REQUIRED' USING errcode='22023';
 END IF;
 -- Canonical writer performs tenant, payment/entitlement and quota checks,
 -- product/stock locking and validations. Any failure rolls back both updates.
 PERFORM public.save_catalog_product_with_shipping(
   shop,product,category,product_name,product_description,
   product_price,photo_urls,options,product_sku,product_barcode,
   promotional_price,product_cost,measures
 );
 UPDATE public.products p SET featured_launch=save_catalog_product_with_launch.featured_launch
 WHERE p.id=product AND p.store_id=shop;
 IF NOT FOUND THEN
   RAISE EXCEPTION 'FEATURED_LAUNCH_PRODUCT_MISSING';
 END IF;
END
$function$;
REVOKE ALL ON FUNCTION public.save_catalog_product_with_launch(
 uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,jsonb,boolean
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.save_catalog_product_with_launch(
 uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,jsonb,boolean
) TO authenticated;

-- Vitrine V2: expose the persisted launch flag without changing catalog rights or pricing.
CREATE OR REPLACE FUNCTION public.public_catalog(shop_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_rights jsonb;
  v_theme jsonb;
  v_show_price boolean;
BEGIN
  SELECT commercial_private.rights(s.id) INTO v_rights
  FROM public.stores s WHERE s.slug = shop_slug;
  IF v_rights IS NULL OR (v_rights->>'allowed')::boolean IS DISTINCT FROM TRUE THEN
    RETURN NULL;
  END IF;
  SELECT public.normalize_storefront_theme(s.published,s.sales_mode)
    INTO v_theme FROM public.stores s WHERE s.slug=shop_slug;
  v_show_price := v_theme#>'{settings,showPrice}' = 'true'::jsonb;
  RETURN (
 select jsonb_build_object('id',s.id,'slug',s.slug,'sales_mode',s.sales_mode,'theme',cfg.theme,
 'google_site_verification',s.google_site_verification,
 'categoryPhotos',coalesce((select jsonb_object_agg(c.name,c.photo) from public.categories c where c.store_id=s.id and c.photo is not null and exists(select 1 from public.products p where p.store_id=s.id and p.category_id=c.id and p.visible)),'{}'::jsonb),
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'featured_launch',p.featured_launch,
 'category',c.name,'description',p.description,'photos',array(select distinct_gallery.url from (select a.url,min(a.pos) pos from unnest(p.photos) with ordinality a(url,pos) where a.url=any(media.urls) group by a.url) distinct_gallery order by distinct_gallery.pos),
 'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'photo',case when v.photo=any(media.urls) then v.photo else null end,'attributes',v.attributes,'stock',v.stock)
   || case when flags.show_price then jsonb_build_object('price_cents',v.price_cents) else '{}'::jsonb end order by v.label,v.id)
 from public.variants v where v.store_id=s.id and v.product_id=p.id),'[]'::jsonb))
   || case when flags.show_price then jsonb_build_object('price_cents',p.price_cents,'sale_price_cents',p.sale_price_cents) else '{}'::jsonb end order by p.name,p.id)
 from public.products p left join public.categories c on c.store_id=p.store_id and c.id=p.category_id
 cross join lateral (select commercial_private.public_product_photo_urls(s.id,p.id,(rights.state->'limits'->>'photos_per_product')::int) urls) media
 where p.store_id=s.id and p.visible),'[]'::jsonb))
 from public.stores s
 cross join lateral (select v_rights state) rights
 cross join lateral (select v_theme as theme) cfg
 cross join lateral (select v_show_price as show_price) flags
 where s.slug=shop_slug and public.shop_available(s.id) and (rights.state->>'allowed')::boolean is true
  );
END;
$function$

