-- CANDIDATE ONLY. Validate on dedicated PG17 and generate a versioned migration before release.
create table public.product_category_links (
 store_id uuid not null, product_id uuid not null, category_id uuid not null,
 primary key(store_id,product_id,category_id),
 foreign key(store_id,product_id) references public.products(store_id,id) on delete cascade,
 foreign key(store_id,category_id) references public.categories(store_id,id) on delete cascade
);
create index product_category_links_category on public.product_category_links(store_id,category_id,product_id);
alter table public.product_category_links enable row level security;
revoke all on public.product_category_links from public,anon,authenticated;
grant select on public.product_category_links to authenticated;
create policy product_category_links_merchant_read on public.product_category_links
 for select to authenticated using (public.owns_store(store_id));
insert into public.product_category_links(store_id,product_id,category_id)
 select store_id,id,category_id from public.products where category_id is not null;

-- category_id remains the primary projection for legacy callers; membership is the relation.
create function commercial_private.sync_product_primary_category()
 returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if old.category_id is not distinct from new.category_id then return new; end if;
  delete from public.product_category_links where store_id=old.store_id and product_id=old.id and category_id=old.category_id;
 end if;
 if new.category_id is not null then
  insert into public.product_category_links(store_id,product_id,category_id)
  values(new.store_id,new.id,new.category_id) on conflict do nothing;
 end if;
 return new;
end $$;
revoke all on function commercial_private.sync_product_primary_category() from public,anon,authenticated;
create trigger sync_product_primary_category after insert or update of category_id on public.products
 for each row execute function commercial_private.sync_product_primary_category();
alter table public.products drop constraint products_store_id_category_id_fkey;
alter table public.products add constraint products_store_id_category_id_fkey
 foreign key(store_id,category_id) references public.categories(store_id,id) on delete set null (category_id);

create function public.save_catalog_product_with_categories(
 shop uuid, product uuid, category_ids uuid[], product_name text, product_description text,
 product_price integer, photo_urls text[], options jsonb, product_sku text,
 product_barcode text, promotional_price integer, product_cost integer, measures jsonb default null
) returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); selected uuid[];
begin
 if actor is null or shop is null or product is null or not commercial_private.owner_verified(shop,actor)
  or not public.owns_store(shop) then raise exception 'OPERATION_TENANT_DENIED' using errcode='42501'; end if;
 perform personalized_private.lock_shop(shop);
 if category_ids is null or array_position(category_ids,null) is not null then
  raise exception 'OPERATION_CATEGORY_INVALID' using errcode='22023'; end if;
 select coalesce(array_agg(category order by position),'{}'::uuid[]) into selected
 from (select category,min(position) position from unnest(category_ids) with ordinality as items(category,position) group by category) dedup;
 if exists(select 1 from unnest(selected) as item(id) where not exists(select 1 from public.categories c where c.store_id=shop and c.id=item.id))
  then raise exception 'OPERATION_TENANT_DENIED' using errcode='42501'; end if;
 perform public.save_catalog_product_with_shipping(shop,product,selected[1],product_name,product_description,
   product_price,photo_urls,options,product_sku,product_barcode,promotional_price,product_cost,measures);
 delete from public.product_category_links l where l.store_id=shop and l.product_id=product and not(l.category_id=any(selected));
 insert into public.product_category_links(store_id,product_id,category_id)
  select shop,product,item.id from unnest(selected) as item(id) on conflict do nothing;
end $$;
revoke all on function public.save_catalog_product_with_categories(uuid,uuid,uuid[],text,text,integer,text[],jsonb,text,text,integer,integer,jsonb) from public,anon;
grant execute on function public.save_catalog_product_with_categories(uuid,uuid,uuid[],text,text,integer,text[],jsonb,text,text,integer,integer,jsonb) to authenticated;
-- Emergency fix 2/2: evaluate theme normalization and price visibility once per request.
-- Required after 20261212214626; no permission, billing, media or business changes.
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
 'categoryPhotos',coalesce((select jsonb_object_agg(c.name,c.photo) from public.categories c where c.store_id=s.id and c.photo is not null and exists(select 1 from public.products p where p.store_id=s.id and p.visible and exists(select 1 from public.product_category_links l where l.store_id=p.store_id and l.product_id=p.id and l.category_id=c.id))),'{}'::jsonb),
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,
 'category',coalesce(c.name,members.names->>0),'categories',members.names,'description',p.description,'photos',array(select distinct_gallery.url from (select a.url,min(a.pos) pos from unnest(p.photos) with ordinality a(url,pos) where a.url=any(media.urls) group by a.url) distinct_gallery order by distinct_gallery.pos),
 'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'photo',case when v.photo=any(media.urls) then v.photo else null end,'attributes',v.attributes,'stock',v.stock)
   || case when flags.show_price then jsonb_build_object('price_cents',v.price_cents) else '{}'::jsonb end order by v.label,v.id)
 from public.variants v where v.store_id=s.id and v.product_id=p.id),'[]'::jsonb))
   || case when flags.show_price then jsonb_build_object('price_cents',p.price_cents,'sale_price_cents',p.sale_price_cents) else '{}'::jsonb end order by p.name,p.id)
 from public.products p left join public.categories c on c.store_id=p.store_id and c.id=p.category_id
 cross join lateral (select coalesce(jsonb_agg(cat.name order by (cat.id=p.category_id) desc nulls last,cat.name,cat.id),'[]'::jsonb) names from public.product_category_links link join public.categories cat on cat.store_id=link.store_id and cat.id=link.category_id where link.store_id=p.store_id and link.product_id=p.id) members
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


