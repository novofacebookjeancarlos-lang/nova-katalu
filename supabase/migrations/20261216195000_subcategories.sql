BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE public.subcategories (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid NOT NULL,
 category_id uuid NOT NULL,
 name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 100),
 UNIQUE(store_id,category_id,id),
 UNIQUE(store_id,category_id,name),
 FOREIGN KEY(store_id,category_id) REFERENCES public.categories(store_id,id) ON DELETE CASCADE
);
ALTER TABLE public.subcategories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.subcategories FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.subcategories TO authenticated;
CREATE POLICY subcategories_owner_read ON public.subcategories FOR SELECT TO authenticated USING (public.owns_store(store_id));
ALTER TABLE public.products ADD COLUMN subcategory_id uuid;
ALTER TABLE public.products ADD CONSTRAINT products_subcategory_fk FOREIGN KEY(store_id,category_id,subcategory_id)
 REFERENCES public.subcategories(store_id,category_id,id) ON DELETE SET NULL (subcategory_id);
ALTER TABLE public.products ADD CONSTRAINT products_subcategory_requires_category CHECK(subcategory_id IS NULL OR category_id IS NOT NULL);
CREATE INDEX products_store_subcategory_idx ON public.products(store_id,category_id,subcategory_id) WHERE subcategory_id IS NOT NULL;
CREATE FUNCTION personalized_private.clear_product_subcategory() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $fn$
BEGIN
 IF NEW.category_id IS DISTINCT FROM OLD.category_id AND NEW.subcategory_id IS NOT DISTINCT FROM OLD.subcategory_id THEN
   NEW.subcategory_id:=NULL;
 END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER product_clear_subcategory BEFORE UPDATE OF category_id ON public.products FOR EACH ROW EXECUTE FUNCTION personalized_private.clear_product_subcategory();
CREATE FUNCTION public.commercial_subcategory_mutation(shop uuid, mutation text, category_id uuid, subcategory_id uuid, subcategory_name text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE selected_id uuid; allowed jsonb;
BEGIN
 IF shop IS NULL OR auth.uid() IS NULL OR NOT commercial_private.owner_verified(shop,auth.uid()) OR mutation IS NULL OR mutation NOT IN ('new','edit','delete')
 THEN RAISE EXCEPTION 'SUBCATEGORY_SCOPE_DENIED' USING errcode='42501'; END IF;
 IF category_id IS NULL OR (mutation='new' AND subcategory_id IS NOT NULL) OR (mutation<>'new' AND subcategory_id IS NULL)
 OR (mutation<>'delete' AND (subcategory_name IS NULL OR length(btrim(subcategory_name)) NOT BETWEEN 1 AND 100))
 THEN RAISE EXCEPTION 'SUBCATEGORY_INPUT_INVALID' USING errcode='22023'; END IF;
 PERFORM personalized_private.lock_shop(shop);
 PERFORM 1 FROM public.stores WHERE id=shop FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'SUBCATEGORY_SCOPE_DENIED' USING errcode='42501'; END IF;
 IF mutation<>'delete' THEN
   allowed:=public.commercial_operational_access(shop,'catalog.category.write');
   IF (allowed->>'allowed')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'COMMERCIAL_CATEGORY_RIGHT_DENIED' USING errcode='42501'; END IF;
 END IF;
 IF mutation='new' THEN
   INSERT INTO public.subcategories(store_id,category_id,name) VALUES(shop,category_id,btrim(subcategory_name)) RETURNING id INTO selected_id;
 ELSIF mutation='edit' THEN
   UPDATE public.subcategories sc SET name=btrim(subcategory_name) WHERE sc.store_id=shop AND sc.category_id=commercial_subcategory_mutation.category_id AND sc.id=subcategory_id RETURNING sc.id INTO selected_id;
 ELSE
   DELETE FROM public.subcategories sc WHERE sc.store_id=shop AND sc.category_id=commercial_subcategory_mutation.category_id AND sc.id=subcategory_id RETURNING sc.id INTO selected_id;
 END IF;
 IF selected_id IS NULL THEN RAISE EXCEPTION 'SUBCATEGORY_NOT_FOUND' USING errcode='42501'; END IF;
 RETURN selected_id;
END $fn$;
REVOKE ALL ON FUNCTION public.commercial_subcategory_mutation(uuid,text,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.commercial_subcategory_mutation(uuid,text,uuid,uuid,text) TO authenticated;
CREATE FUNCTION public.save_catalog_product_with_subcategory(shop uuid, product uuid, category uuid, subcategory uuid, product_name text, product_description text, product_price integer, photo_urls text[], options jsonb, product_sku text, product_barcode text, promotional_price integer, product_cost integer, measures jsonb, featured_launch boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 PERFORM public.save_catalog_product_with_launch(shop,product,category,product_name,product_description,product_price,photo_urls,options,product_sku,product_barcode,promotional_price,product_cost,measures,featured_launch);
 IF subcategory IS NOT NULL AND category IS NULL THEN RAISE EXCEPTION 'SUBCATEGORY_REQUIRES_CATEGORY' USING errcode='22023'; END IF;
 UPDATE public.products p SET subcategory_id=subcategory WHERE p.id=product AND p.store_id=shop AND p.subcategory_id IS DISTINCT FROM subcategory;
END $fn$;
REVOKE ALL ON FUNCTION public.save_catalog_product_with_subcategory(uuid,uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,jsonb,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.save_catalog_product_with_subcategory(uuid,uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,jsonb,boolean) TO authenticated;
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
CREATE OR REPLACE FUNCTION public.merchant_product_page(shop uuid, page_offset integer, category uuid, visibility text, sort_by text, phrase text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  term text := lower(coalesce(phrase,''));
begin
  if not coalesce(public.owns_store(shop),false) then
    raise exception 'MERCHANT_PRODUCT_PAGE_ACCESS_DENIED' using errcode = '42501';
  end if;
  if page_offset is null or page_offset < 0 or page_offset > 100000 or length(term) > 250 then
    raise exception 'MERCHANT_PRODUCT_PAGE_INVALID_FILTER' using errcode = '22023';
  end if;
  return (
    with page as materialized (
      select p.id,p.category_id,p.subcategory_id,p.name,p.price_cents,p.sale_price_cents,p.photos,
             p.visible,p.archived_at,p.sku
      from public.products p
      where p.store_id=shop and (category is null or p.category_id=category)
        and case when visibility='archived' then p.archived_at is not null
          else p.archived_at is null and (
            coalesce(visibility,'') not in ('visible','hidden') or p.visible=(visibility='visible')) end
        and (term='' or strpos(lower(p.name),term)>0 or strpos(lower(p.sku),term)>0
          or strpos(lower(p.barcode),term)>0 or exists (
            select 1 from public.variants v where v.store_id=shop and v.product_id=p.id
              and strpos(lower(v.sku),term)>0))
      order by case when sort_by='price' then p.price_cents end,
               case when sort_by is distinct from 'price' then p.name end, p.id
      offset page_offset limit 51
    )
    select coalesce(jsonb_agg(to_jsonb(page)||jsonb_build_object('variants',(
      select coalesce(jsonb_agg(jsonb_build_object('stock',v.stock,'photo',v.photo) order by v.id),'[]'::jsonb)
      from public.variants v where v.store_id=shop and v.product_id=page.id
    )) order by case when sort_by='price' then page.price_cents end,
                case when sort_by is distinct from 'price' then page.name end,page.id),'[]'::jsonb)
    from page
  );
end;
$function$;
NOTIFY pgrst,'reload schema';
COMMIT;
