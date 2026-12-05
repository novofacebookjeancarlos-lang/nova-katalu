-- FELIPE/ADAO/EVA review-only. One canonical visibility operation; no
-- new product, variant or stock creator. Apply ONLY in disposable PG17.
BEGIN;
SET LOCAL lock_timeout='5s';

-- This is the SAME canonical M09 product writer, not a second RPC or a
-- different stock authority. The only body change is lock order; quota reserve,
-- single commit, photo/variant handling and stock ledger remain intact.
create or replace function public.save_catalog_product(
 shop uuid, product uuid, category uuid, product_name text, product_description text,
 product_price integer, photo_urls text[], options jsonb
) returns void language plpgsql security definer set search_path='' as $$
declare option record; vid uuid; existing_store uuid; is_new boolean;
  existing_variant uuid; initial_effect text; quota_reservation uuid; new_stock integer;
begin
  if auth.uid() is null or not public.owns_store(shop) then raise exception 'Loja indisponível'; end if;
  if product is null or trim(coalesce(product_name,''))='' or product_price is null or product_price<0
    or coalesce(jsonb_typeof(options),'null')<>'array' or jsonb_array_length(options) not between 1 and 200
    or cardinality(photo_urls)>100 then raise exception 'Verifique fotos e variações'; end if;
  -- Shared economic/product mutex BEFORE store row: same order as Roberto/Adão.
  perform personalized_private.lock_shop(shop);
  perform 1 from public.stores where id=shop for update;
  select store_id into existing_store from public.products where id=product for update;
  is_new:=not found;
  if existing_store is not null and existing_store<>shop then raise exception 'Produto indisponível'; end if;
  if is_new then quota_reservation:=public.commerce_reserve_product_creation(shop,auth.uid(),product); end if;
  insert into public.products(id,store_id,category_id,name,description,price_cents,photos,visible)
  values(product,shop,category,trim(product_name),product_description,product_price,photo_urls,true)
  on conflict(id) do update set category_id=excluded.category_id,name=excluded.name,description=excluded.description,
    price_cents=excluded.price_cents,photos=excluded.photos where products.store_id=shop;
  for option in select * from jsonb_to_recordset(options)
    as entry(id uuid,label text,stock integer,price_cents integer,photo text,attributes jsonb)
  loop
    vid:=option.id;
    new_stock:=option.stock;
    if vid is null or new_stock is null or new_stock<0 then
      raise exception 'Cada variação precisa de identificação e estoque válido'; end if;
    select v.id into existing_variant from public.variants v
      where v.id=vid and v.store_id=shop and v.product_id=product for update;
    if found then
      update public.variants set label=trim(option.label),price_cents=option.price_cents,
          photo=option.photo,attributes=coalesce(option.attributes,'{}'::jsonb)
        where id=vid and store_id=shop and product_id=product;
    else
      insert into public.variants(id,store_id,product_id,label,stock,price_cents,photo,attributes)
        values(vid,shop,product,trim(option.label),0,option.price_cents,option.photo,
          coalesce(option.attributes,'{}'::jsonb));
      if new_stock>0 then
        initial_effect:=public.commerce_apply_stock_operation(shop,'online',
           'catalog:initial:'||vid::text,'receive',
           jsonb_build_array(jsonb_build_object('variant_id',vid,'quantity',new_stock)));
        if initial_effect<>'applied' then raise exception 'STOCK_INIT_FAILED'; end if;
      end if;
    end if;
  end loop;
  -- Never remove a stocked or audited SKU simply because another tab submitted
  -- a partial/stale options list; ledger FKs also protect historically sold SKUs.
  if exists(select 1 from public.variants v where v.store_id=shop and v.product_id=product
    and not exists(select 1 from jsonb_array_elements(options) entry
      where entry->>'id'=v.id::text) and v.stock<>0)
  then raise exception 'Retire o estoque antes de excluir variações'; end if;
  delete from public.variants v where v.store_id=shop and v.product_id=product and v.stock=0
    and not exists(select 1 from jsonb_array_elements(options) entry
      where entry->>'id'=v.id::text);
  if is_new then
    if not public.commercial_commit_product_usage(quota_reservation,product,product,auth.uid())
    then raise exception 'COMMERCIAL_USAGE_COMMIT_DENIED'; end if;
  end if;
end $$;
revoke all on function public.save_catalog_product(uuid,uuid,uuid,text,text,integer,text[],jsonb)
 from public,anon;
grant execute on function public.save_catalog_product(uuid,uuid,uuid,text,text,integer,text[],jsonb)
 to authenticated;


-- Keep order settlement/stock operations alive even after subscription expiry.
-- A pure inventory update or hiding a product never increases paid usage.
CREATE OR REPLACE FUNCTION personalized_private.check_catalog_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE shop uuid;item uuid;enforce boolean:=tg_op<>'DELETE';
BEGIN
 -- OLD and NEW are anonymous records: PostgreSQL can resolve fields in
 -- every CASE expression branch even when that branch is never executed.
 -- Select PL/pgSQL branches by table and operation before field access.
 IF tg_table_name='products' THEN
   IF tg_op='DELETE' THEN shop:=old.store_id;item:=old.id;
   ELSE shop:=new.store_id;item:=new.id;END IF;
 ELSIF tg_table_name='variants' THEN
   IF tg_op='DELETE' THEN shop:=old.store_id;item:=old.product_id;
   ELSE shop:=new.store_id;item:=new.product_id;END IF;
 ELSE RAISE EXCEPTION 'STOCK_TRIGGER_INVALID_TABLE' USING errcode='42501';
 END IF;
 IF tg_op='UPDATE' AND tg_table_name='products' THEN
  IF new.visible=false AND
   (to_jsonb(new)-'visible'-'updated_at')=
   (to_jsonb(old)-'visible'-'updated_at')
  THEN enforce:=false;END IF;
 ELSIF tg_op='UPDATE' AND tg_table_name='variants' THEN
  IF (to_jsonb(new)-'stock'-'safety_stock'-'updated_at')=
     (to_jsonb(old)-'stock'-'safety_stock'-'updated_at')
  THEN enforce:=false;END IF;
 END IF;
 PERFORM personalized_private.refresh_catalog_usage(shop,item,enforce);
 RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION personalized_private.check_catalog_write()
 FROM PUBLIC,anon,authenticated,service_role;

-- This is the ONLY merchant publication writer; catalog creation remains
-- save_catalog_product_cost -> save_catalog_product and its transactional usage.
CREATE FUNCTION public.commercial_set_product_visibility(
 shop uuid,actor uuid,product_ids uuid[],make_visible boolean
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE available jsonb;affected integer;
BEGIN
 IF shop IS NULL OR actor IS NULL OR auth.uid() IS DISTINCT FROM actor
   OR NOT commercial_private.owner_verified(shop,actor)
   OR make_visible IS NULL OR product_ids IS NULL
   OR cardinality(product_ids) NOT BETWEEN 1 AND 100
   OR EXISTS(SELECT 1 FROM unnest(product_ids) AS x(id) WHERE x.id IS NULL)
   OR (SELECT count(DISTINCT x.id) FROM unnest(product_ids) AS x(id))<>cardinality(product_ids)
 THEN RAISE EXCEPTION 'COMMERCIAL_VISIBILITY_INVALID' USING errcode='42501';END IF;
 PERFORM personalized_private.lock_shop(shop);
 PERFORM 1 FROM public.stores WHERE id=shop FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_VISIBILITY_STORE_MISSING' USING errcode='42501';END IF;
 IF make_visible THEN
  available:=public.commercial_operational_access(shop,'catalog.publish');
  IF (available->>'allowed')::boolean IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'COMMERCIAL_PUBLICATION_DENIED' USING errcode='42501';END IF;
 END IF;
 IF (SELECT count(*) FROM public.products WHERE store_id=shop AND id=ANY(product_ids))
   <>cardinality(product_ids)
 THEN RAISE EXCEPTION 'COMMERCIAL_VISIBILITY_TENANT_MISMATCH' USING errcode='42501';END IF;
 UPDATE public.products SET visible=make_visible
  WHERE store_id=shop AND id=ANY(product_ids);
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected<>cardinality(product_ids)
 THEN RAISE EXCEPTION 'COMMERCIAL_VISIBILITY_CONFLICT' USING errcode='40001';END IF;
 RETURN affected;
END $fn$;
REVOKE ALL ON FUNCTION public.commercial_set_product_visibility(uuid,uuid,uuid[],boolean)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.commercial_set_product_visibility(uuid,uuid,uuid[],boolean)
 TO authenticated;

-- The surviving merchant writers are SECURITY DEFINER and only the stock
-- RPC may update on-hand stock. Merchant direct table DML is retired.
REVOKE INSERT,UPDATE,DELETE ON public.products,public.variants
 FROM PUBLIC,anon,authenticated;
COMMIT;
