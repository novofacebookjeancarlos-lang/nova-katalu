create or replace function public.public_catalog(shop_slug text) returns jsonb
language sql stable security definer set search_path = ''
as $$
 select jsonb_build_object('id',s.id,'slug',s.slug,'theme',s.published,
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,
 'category',c.name,'description',p.description,'price_cents',p.price_cents,'sale_price_cents',p.sale_price_cents,'photos',p.photos,
 'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'photo',v.photo,'attributes',v.attributes,'stock',v.stock,'price_cents',v.price_cents) order by v.label,v.id)
 from public.variants v where v.store_id=s.id and v.product_id=p.id),'[]'::jsonb)) order by p.name,p.id)
 from public.products p left join public.categories c on c.store_id=p.store_id and c.id=p.category_id
 where p.store_id=s.id and p.visible),'[]'::jsonb))
 from public.stores s where s.slug=shop_slug and public.shop_available(s.id)
$$;

