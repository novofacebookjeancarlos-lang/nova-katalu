-- One authenticated product metadata entry used by manual entry AND import.
-- Retire two obsolete intermediary RPCs; preserve the existing atomic quota/stock primitive.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION public.save_catalog_product_cost(
 shop uuid, product uuid, category uuid, product_name text,
 product_description text, product_price integer, photo_urls text[],
 options jsonb, product_sku text, product_barcode text,
 promotional_price integer, product_cost integer
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid:=auth.uid(); decision jsonb;
BEGIN
 IF actor IS NULL OR shop IS NULL OR product IS NULL
   OR NOT commercial_private.owner_verified(shop,actor)
   OR NOT public.owns_store(shop)
 THEN RAISE EXCEPTION 'OPERATION_TENANT_DENIED' USING errcode='42501'; END IF;

 -- Financial/commercial tenant lock BEFORE the historical per-product lock.
 PERFORM personalized_private.lock_shop(shop);
 PERFORM 1 FROM public.stores s WHERE s.id=shop AND s.owner_id=actor
   AND s.suspended_at IS NULL FOR UPDATE;
 IF NOT FOUND OR NOT commercial_private.owner_verified(shop,actor)
 THEN RAISE EXCEPTION 'OPERATION_TENANT_DENIED' USING errcode='42501'; END IF;
 decision:=public.commercial_operational_access(shop,'catalog.product.write');
 IF decision->>'allowed' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'COMMERCIAL_ENTITLEMENT_DENIED' USING errcode='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.products p WHERE p.id=product AND p.store_id<>shop)
   OR (category IS NOT NULL AND NOT EXISTS(
       SELECT 1 FROM public.categories c WHERE c.id=category AND c.store_id=shop))
 THEN RAISE EXCEPTION 'OPERATION_TENANT_DENIED' USING errcode='42501'; END IF;
 IF product_price IS NULL OR product_price<0
   OR (product_cost IS NOT NULL AND product_cost<0)
   OR (promotional_price IS NOT NULL AND
        (promotional_price<0 OR promotional_price>=product_price))
 THEN RAISE EXCEPTION 'OPERATION_PRODUCT_PRICE_INVALID' USING errcode='22023'; END IF;

 -- Use the canonical product/stock authority directly. The editor no longer
 -- invokes the retired chain of details/offer wrappers. Clear a prior discount
 -- before changing its base price, within the same transaction and tenant lock.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(product::text,0));
 UPDATE public.products p SET sale_price_cents=NULL
 WHERE p.id=product AND p.store_id=shop;
 PERFORM public.save_catalog_product(shop,product,category,product_name,
  product_description,product_price,photo_urls,options);
 UPDATE public.products p SET sku=nullif(trim(product_sku),''),
  barcode=nullif(trim(product_barcode),''),sale_price_cents=promotional_price,
  cost_cents=product_cost WHERE p.id=product AND p.store_id=shop;
 IF NOT FOUND THEN RAISE EXCEPTION 'OPERATION_PRODUCT_MISSING'; END IF;
 UPDATE public.variants v SET sku=nullif(trim(o.sku),'')
 FROM jsonb_to_recordset(options) AS o(id uuid,sku text)
 WHERE v.id=o.id AND v.product_id=product AND v.store_id=shop;
END $fn$;
REVOKE ALL ON FUNCTION public.save_catalog_product_cost(uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.save_catalog_product_cost(uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer)
 TO authenticated;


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
      variants jsonb, sku text, barcode text, visible boolean, sale_price_cents integer)
  loop
    select id into category_id from public.categories
    where store_id = shop and name = item.category;
    if item.category is not null and category_id is null then raise exception 'Categoria indisponível'; end if;

    product_id := gen_random_uuid();
    select jsonb_agg(value || jsonb_build_object('id',gen_random_uuid())) into identified_variants
    from jsonb_array_elements(item.variants);

    perform public.save_catalog_product_cost(shop, product_id, category_id, item.name,
      item.description, item.price_cents, item.photos, identified_variants, item.sku, item.barcode, item.sale_price_cents, NULL);
    if not coalesce(item.visible, false) then
      update public.products set visible = false where store_id = shop and id = product_id;
    end if;
  end loop;

  return true;
end
$function$;

REVOKE ALL ON FUNCTION public.import_catalog_backup(uuid,text,text[],jsonb) FROM PUBLIC,anon,authenticated,service_role;
DROP FUNCTION public.save_catalog_product_offer(uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer) RESTRICT;
DROP FUNCTION public.save_catalog_product_details(uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text) RESTRICT;
COMMIT;
