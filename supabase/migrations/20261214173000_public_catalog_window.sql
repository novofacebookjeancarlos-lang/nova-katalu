-- Bounded public read alongside the legacy full catalog contract.
create function public.public_catalog_window(
  shop_slug text, page_offset integer default 0, category_name text default null,
  phrase text default null, product_ref uuid default null, variant_refs uuid[] default null,
  product_refs uuid[] default null
)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_rights jsonb;
  v_theme jsonb;
  v_show_price boolean;
  v_available_only boolean;
  v_query text := pg_catalog.lower(pg_catalog.translate(pg_catalog.left(coalesce(phrase,''),100),
    'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ','aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC'));
  v_offset integer := greatest(0,coalesce(page_offset,0));
BEGIN
  IF v_offset > 100000 OR coalesce(cardinality(variant_refs),0) > 50
    OR coalesce(cardinality(product_refs),0) > 50 THEN RETURN NULL; END IF;
  SELECT commercial_private.rights(s.id) INTO v_rights
  FROM public.stores s WHERE s.slug = shop_slug;
  IF v_rights IS NULL OR (v_rights->>'allowed')::boolean IS DISTINCT FROM TRUE THEN
    RETURN NULL;
  END IF;
  SELECT public.normalize_storefront_theme(s.published,s.sales_mode)
    INTO v_theme FROM public.stores s WHERE s.slug=shop_slug;
  v_show_price := v_theme#>'{settings,showPrice}' = 'true'::jsonb;
  v_available_only := coalesce(v_theme#>'{settings,showSoldOut}' = 'false'::jsonb,false);
  RETURN (
 with eligible as materialized (
   select p.id, p.store_id, p.name, p.category_id, c.name as category
   from public.products p
   join public.stores st on st.id=p.store_id and st.slug=shop_slug
   left join public.categories c on c.store_id=p.store_id and c.id=p.category_id
   where p.visible
   and (not v_available_only or exists(select 1 from public.variants v where v.store_id=p.store_id and v.product_id=p.id and v.stock>0))
 ), candidates as materialized (
   select e.id,e.name
   from eligible e
   where case
     when product_ref is not null then e.id=product_ref or e.category_id=(select target.category_id from eligible target where target.id=product_ref)
     when variant_refs is not null then exists(select 1 from public.variants v where v.store_id=e.store_id and v.product_id=e.id and v.id=any(variant_refs))
     when product_refs is not null then e.id=any(product_refs)
     else (coalesce(category_name,'')='' or e.category=category_name)
       and strpos(lower(translate(e.name||' '||coalesce(e.category,''),
         'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ','aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC')),v_query)>0
   end
   order by coalesce(e.id=product_ref,false) desc,e.name,e.id
   limit case when product_ref is not null then 7 when variant_refs is not null or product_refs is not null then 50 else 49 end
   offset v_offset
 ), selected as (
   select id from candidates
   order by coalesce(id=product_ref,false) desc,name,id
   limit case when variant_refs is null and product_refs is null then 48 else 50 end
 )
 , launch_ids as materialized (
   select e.id from eligible e join public.products p on p.id=e.id and p.store_id=e.store_id
   where v_theme->>'layoutId'='vitrine2' and p.featured_launch
     and v_offset=0 and v_query='' and coalesce(category_name,'')=''
     and product_ref is null and variant_refs is null and product_refs is null
   order by e.name,e.id limit 16
 ), projected as materialized (
   select p.id,p.name, jsonb_build_object('id',p.id,'name',p.name,'featured_launch',p.featured_launch,
 'category',c.name,'description',p.description,'photos',array(select distinct_gallery.url from (select a.url,min(a.pos) pos from unnest(p.photos) with ordinality a(url,pos) where a.url=any(media.urls) group by a.url) distinct_gallery order by distinct_gallery.pos),
 'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'photo',case when v.photo=any(media.urls) then v.photo else null end,'attributes',v.attributes,'stock',v.stock)
   || case when v_show_price then jsonb_build_object('price_cents',v.price_cents) else '{}'::jsonb end order by v.label,v.id)
 from public.variants v where v.store_id=p.store_id and v.product_id=p.id),'[]'::jsonb))
   || case when v_show_price then jsonb_build_object('price_cents',p.price_cents,'sale_price_cents',p.sale_price_cents) else '{}'::jsonb end as entry
   from public.products p left join public.categories c on c.store_id=p.store_id and c.id=p.category_id
 cross join lateral (select commercial_private.public_product_photo_urls(p.store_id,p.id,(v_rights->'limits'->>'photos_per_product')::int) urls) media

   where p.id in (select id from selected union select id from launch_ids)
 )
 select jsonb_build_object('id',s.id,'slug',s.slug,'sales_mode',s.sales_mode,'theme',cfg.theme,
  'google_site_verification',s.google_site_verification,
 'categories',(select coalesce(jsonb_agg(category order by category),'[]'::jsonb) from (select distinct category from eligible where category is not null) names),
 'hasMore',(product_ref is null and variant_refs is null and product_refs is null and (select count(*) from candidates)>48),
 'categoryPhotos',coalesce((select jsonb_object_agg(c.name,c.photo) from public.categories c where c.store_id=s.id and c.photo is not null and exists(select 1 from public.products p where p.store_id=s.id and p.category_id=c.id and p.visible)),'{}'::jsonb),
 'products',coalesce((select jsonb_agg(entry order by name,id) from projected where id in (select id from selected)),'[]'::jsonb),
 'launchProducts',coalesce((select jsonb_agg(entry order by name,id) from projected where id in (select id from launch_ids)),'[]'::jsonb))
 from public.stores s
 cross join lateral (select v_rights state) rights
 cross join lateral (select v_theme as theme) cfg
 where s.slug=shop_slug and public.shop_available(s.id) and (rights.state->>'allowed')::boolean is true
  );
END;
$function$;


revoke all on function public.public_catalog_window(text,integer,text,text,uuid,uuid[],uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.public_catalog_window(text,integer,text,text,uuid,uuid[],uuid[]) to anon,authenticated;
