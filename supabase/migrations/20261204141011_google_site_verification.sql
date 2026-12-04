alter table public.stores add column google_site_verification text
  check (google_site_verification is null or google_site_verification ~ '^[A-Za-z0-9_-]{1,255}$');

-- The verification token is public by design and follows the existing published-store filter.
CREATE OR REPLACE FUNCTION public.public_catalog(shop_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('id',s.id,'slug',s.slug,'sales_mode',s.sales_mode,'theme',cfg.theme,
 'google_site_verification',s.google_site_verification,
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
