-- Premium metadata only. Existing store, product, variant, asset and order IDs remain intact.
-- The existing import receipt, stock operations, photo cap and RLS remain authoritative.
BEGIN;
SET LOCAL lock_timeout='5s';

CREATE FUNCTION commercial_private.valid_rail_views(views jsonb, photos text[])
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $fn$
DECLARE entry jsonb; url text; seen text[]:='{}';
BEGIN
 IF jsonb_typeof(views) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
 IF jsonb_array_length(views)>50 THEN RETURN false; END IF;
 FOR entry IN SELECT value FROM jsonb_array_elements(views) LOOP
  IF jsonb_typeof(entry) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(entry) AS k(key) WHERE key NOT IN ('front','back','side','hanger'))
   OR jsonb_typeof(entry->'front') IS DISTINCT FROM 'string'
   OR jsonb_typeof(entry->'back') IS DISTINCT FROM 'string'
   OR jsonb_typeof(entry->'hanger') IS DISTINCT FROM 'boolean'
   OR (entry?'side' AND jsonb_typeof(entry->'side') IS DISTINCT FROM 'string')
  THEN RETURN false; END IF;
  FOREACH url IN ARRAY ARRAY[entry->>'front',entry->>'back',entry->>'side'] LOOP
   IF url IS NULL THEN CONTINUE; END IF;
   IF url='' OR (url=ANY(photos)) IS DISTINCT FROM true OR url=ANY(seen) THEN RETURN false; END IF;
   seen:=array_append(seen,url);
  END LOOP;
 END LOOP;
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION commercial_private.valid_rail_views(jsonb,text[]) FROM PUBLIC,anon,authenticated,service_role;
-- Existing trusted service-role product writers must still pass the pure CHECK.
GRANT EXECUTE ON FUNCTION commercial_private.valid_rail_views(jsonb,text[]) TO service_role;

-- The projection cannot reveal hidden, deleted or over-quota photos.
CREATE FUNCTION commercial_private.project_rail_views(views jsonb, allowed text[])
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $fn$
 SELECT coalesce(jsonb_agg(
  CASE WHEN (entry->>'side')=ANY(allowed) THEN entry ELSE entry-'side' END ORDER BY ord),'[]'::jsonb)
 FROM jsonb_array_elements(views) WITH ORDINALITY AS v(entry,ord)
 WHERE (entry->>'front')=ANY(allowed) AND (entry->>'back')=ANY(allowed)
$fn$;
REVOKE ALL ON FUNCTION commercial_private.project_rail_views(jsonb,text[]) FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE public.products ADD COLUMN rail_views jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.products ADD CONSTRAINT product_rail_views_refer_to_gallery
 CHECK(commercial_private.valid_rail_views(rail_views,photos));

-- Old editors do not submit rail_views. Deleting gallery media safely removes its association,
-- but merely changing the cover/order keeps the explicit colorway metadata.
CREATE FUNCTION personalized_private.prune_rail_views() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF NEW.photos IS DISTINCT FROM OLD.photos AND NEW.rail_views IS NOT DISTINCT FROM OLD.rail_views THEN
  NEW.rail_views:=commercial_private.project_rail_views(NEW.rail_views,NEW.photos);
 END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION personalized_private.prune_rail_views() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER product_prune_rail_views BEFORE UPDATE OF photos ON public.products
 FOR EACH ROW EXECUTE FUNCTION personalized_private.prune_rail_views();

-- Only the existing canonical product writer handles prices, stock, quota, and shipping.
CREATE FUNCTION public.save_catalog_product_with_rail_views(
 shop uuid, product uuid, category uuid, subcategory uuid, product_name text,
 product_description text, product_price integer, photo_urls text[], options jsonb,
 product_sku text, product_barcode text, promotional_price integer, product_cost integer,
 measures jsonb, featured_launch boolean, views jsonb
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF auth.uid() IS NULL OR NOT commercial_private.owner_verified(shop,auth.uid()) OR NOT public.owns_store(shop)
 THEN RAISE EXCEPTION 'OPERATION_TENANT_DENIED' USING errcode='42501'; END IF;
 IF commercial_private.valid_rail_views(views,photo_urls) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'RAIL_VIEWS_INVALID' USING errcode='22023'; END IF;
 PERFORM public.save_catalog_product_with_subcategory(shop,product,category,subcategory,product_name,
  product_description,product_price,photo_urls,options,product_sku,product_barcode,promotional_price,product_cost,measures,featured_launch);
 UPDATE public.products p SET rail_views=views WHERE p.id=product AND p.store_id=shop AND p.rail_views IS DISTINCT FROM views;
END $fn$;
REVOKE ALL ON FUNCTION public.save_catalog_product_with_rail_views(uuid,uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,jsonb,boolean,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.save_catalog_product_with_rail_views(uuid,uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,jsonb,boolean,jsonb) TO authenticated;

-- Keep signatures and ACLs of the live functions. The import's existing receipt serializes
-- and rolls back the optional metadata/measure writes together with the products.
CREATE OR REPLACE FUNCTION public.import_catalog_backup(shop uuid, backup_digest text, category_names text[], products jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  item record;
  category_name text;
  category_id uuid;
  product_id uuid;
  identified_variants jsonb;
begin
  if not public.owns_store(shop) then raise exception 'Loja indisponível'; end if;
  if coalesce(jsonb_typeof(products), '') <> 'array'
    or jsonb_array_length(products) not between 1 and 100
    or coalesce(cardinality(category_names), 0) > 100 then
    raise exception 'O backup deve conter até 100 produtos e categorias';
  end if;

  insert into public.catalog_imports(store_id, digest) values (shop, backup_digest)
  on conflict do nothing;
  if not found then return false; end if;

  foreach category_name in array coalesce(category_names, array[]::text[]) loop
    insert into public.categories(store_id, name) values (shop, trim(category_name))
    on conflict (store_id, name) do nothing;
  end loop;

  for item in select * from jsonb_to_recordset(products)
    as product(name text, category text, description text, price_cents integer, photos text[],
      variants jsonb, sku text, barcode text, visible boolean, sale_price_cents integer, cost_cents integer, shipping jsonb, rail_views jsonb)
  loop
    select id into category_id from public.categories
    where store_id = shop and name = item.category;
    if item.category is not null and category_id is null then raise exception 'Categoria indisponível'; end if;

    product_id := gen_random_uuid();
    select jsonb_agg(value || jsonb_build_object('id',gen_random_uuid())) into identified_variants
    from jsonb_array_elements(item.variants);

    if item.rail_views is not null then
      perform public.save_catalog_product_with_rail_views(shop, product_id, category_id, null, item.name,
        item.description, item.price_cents, item.photos, identified_variants, item.sku, item.barcode,
        item.sale_price_cents, item.cost_cents, item.shipping, false, item.rail_views);
    elsif item.shipping is null then
      perform public.save_catalog_product_cost(shop, product_id, category_id, item.name,
        item.description, item.price_cents, item.photos, identified_variants, item.sku, item.barcode, item.sale_price_cents, item.cost_cents);
    else
      perform public.save_catalog_product_with_shipping(shop, product_id, category_id, item.name,
        item.description, item.price_cents, item.photos, identified_variants, item.sku, item.barcode, item.sale_price_cents, item.cost_cents, item.shipping);
    end if;
    if not coalesce(item.visible, false) then
      perform public.commercial_set_product_visibility(shop,auth.uid(),array[product_id],false);
    end if;
  end loop;

  return true;
end
$function$;
CREATE OR REPLACE FUNCTION public.public_catalog_window(shop_slug text, page_offset integer DEFAULT 0, category_name text DEFAULT NULL::text, phrase text DEFAULT NULL::text, product_ref uuid DEFAULT NULL::uuid, variant_refs uuid[] DEFAULT NULL::uuid[], product_refs uuid[] DEFAULT NULL::uuid[])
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
   select p.id, p.store_id, p.name, p.category_id, p.subcategory_id, c.name as category, sc.name as subcategory
   from public.products p
   join public.stores st on st.id=p.store_id and st.slug=shop_slug
   left join public.categories c on c.store_id=p.store_id and c.id=p.category_id
   left join public.subcategories sc on sc.store_id=p.store_id and sc.category_id=p.category_id and sc.id=p.subcategory_id
   where p.visible
   and (not v_available_only or exists(select 1 from public.variants v where v.store_id=p.store_id and v.product_id=p.id and v.stock>0))
 ), candidates as materialized (
   select e.id,e.name
   from eligible e
   where case
     when product_ref is not null then e.id=product_ref or e.category_id=(select target.category_id from eligible target where target.id=product_ref)
     when variant_refs is not null then exists(select 1 from public.variants v where v.store_id=e.store_id and v.product_id=e.id and v.id=any(variant_refs))
     when product_refs is not null then e.id=any(product_refs)
     else (coalesce(category_name,'')='' or e.category=category_name or ('~sub:'||e.subcategory_id::text)=category_name)
       and strpos(lower(translate(e.name||' '||coalesce(e.category,'')||' '||coalesce(e.subcategory,''),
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
 'category',c.name,'subcategory_id',p.subcategory_id,'subcategory',sc.name,'description',p.description,'photos',array(select distinct_gallery.url from (select a.url,min(a.pos) pos from unnest(p.photos) with ordinality a(url,pos) where a.url=any(media.urls) group by a.url) distinct_gallery order by distinct_gallery.pos),
 'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'photo',case when v.photo=any(media.urls) then v.photo else null end,'attributes',v.attributes,'stock',v.stock)
   || case when v_show_price then jsonb_build_object('price_cents',v.price_cents) else '{}'::jsonb end order by v.label,v.id)
 from public.variants v where v.store_id=p.store_id and v.product_id=p.id),'[]'::jsonb))
   || case when v_theme->>'layoutId'='premium-masculino' then
      jsonb_build_object('rail_views',commercial_private.project_rail_views(p.rail_views,media.urls)) else '{}'::jsonb end
   || case when v_show_price then jsonb_build_object('price_cents',p.price_cents,'sale_price_cents',p.sale_price_cents) else '{}'::jsonb end as entry
   from public.products p left join public.categories c on c.store_id=p.store_id and c.id=p.category_id
 left join public.subcategories sc on sc.store_id=p.store_id and sc.category_id=p.category_id and sc.id=p.subcategory_id
 cross join lateral (select commercial_private.public_product_photo_urls(p.store_id,p.id,(v_rights->'limits'->>'photos_per_product')::int) urls) media

   where p.id in (select id from selected union select id from launch_ids)
 )
 select jsonb_build_object('id',s.id,'slug',s.slug,'sales_mode',s.sales_mode,'checkout_delivery_mode',s.checkout_delivery_mode,'theme',cfg.theme,
  'google_site_verification',s.google_site_verification,
 'categories',(select coalesce(jsonb_agg(category order by category),'[]'::jsonb) from (select distinct category from eligible where category is not null) names),
 'subcategories',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'category',category) order by category,name,id),'[]'::jsonb) from (select distinct subcategory_id as id,subcategory as name,category from eligible where subcategory_id is not null and subcategory is not null) sub),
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
COMMIT;
