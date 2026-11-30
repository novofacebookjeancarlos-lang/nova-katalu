alter table public.products add column sale_price_cents integer
  check (sale_price_cents >= 0 and sale_price_cents < price_cents);

create function public.save_catalog_product_offer(
  shop uuid, product uuid, category uuid, product_name text, product_description text,
  product_price integer, photo_urls text[], options jsonb, product_sku text, product_barcode text, promotional_price integer
) returns void language plpgsql security invoker set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(product::text,0));
  update public.products set sale_price_cents = null where id = product and store_id = shop;
  perform public.save_catalog_product(shop, product, category, product_name, product_description,
    product_price, photo_urls, options);

  update public.products
  set sku = nullif(trim(product_sku), ''), barcode = nullif(trim(product_barcode), ''), sale_price_cents = promotional_price
  where id = product and store_id = shop;

  update public.variants variant
  set sku = nullif(trim(option.sku), '')
  from jsonb_to_recordset(options) as option(id uuid, sku text)
  where variant.id = option.id and variant.product_id = product and variant.store_id = shop;
end
$$;

revoke all on function public.save_catalog_product_offer(uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer) from public;
grant execute on function public.save_catalog_product_offer(uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer) to authenticated;


create or replace function public.public_catalog(shop_slug text) returns jsonb
language sql stable security definer set search_path = ''
as $$
 select jsonb_build_object('id',s.id,'slug',s.slug,'theme',s.published,
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,
 'description',p.description,'price_cents',p.price_cents,'sale_price_cents',p.sale_price_cents,'photos',p.photos,
 'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'photo',v.photo,'attributes',v.attributes,'stock',v.stock,'price_cents',v.price_cents) order by v.label,v.id)
 from public.variants v where v.store_id=s.id and v.product_id=p.id),'[]'::jsonb)) order by p.name,p.id)
 from public.products p where p.store_id=s.id and p.visible),'[]'::jsonb))
 from public.stores s where s.slug=shop_slug and public.shop_available(s.id)
$$;

create or replace function public.submit_order(shop uuid, request_key uuid, mode text, customer_name text, basket jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare existing uuid; item record; selected record; sum_cents bigint:=0; snapshot jsonb:='[]';
begin
 if not public.shop_available(shop) then raise exception 'Loja indisponível'; end if;
 if request_key is null or mode not in ('online','whatsapp') or coalesce(length(trim(customer_name)),0) not between 2 and 120
 or coalesce(jsonb_typeof(basket),'null') <> 'array' or jsonb_array_length(basket) not between 1 and 30
 then raise exception 'Pedido inválido'; end if;
 perform pg_advisory_xact_lock(hashtextextended(shop::text||request_key::text,0));
 select id into existing from public.orders where store_id=shop and request_id=request_key;
 if existing is not null then return existing; end if;
 for item in select variant_id,sum(quantity)::bigint as quantity
 from jsonb_to_recordset(basket) as entry(variant_id uuid,quantity integer) group by variant_id order by variant_id
 loop
  select v.id,v.label,v.stock,p.name,coalesce(v.price_cents,p.sale_price_cents,p.price_cents) as price into selected
  from public.variants v join public.products p on p.store_id=v.store_id and p.id=v.product_id
  where v.store_id=shop and v.id=item.variant_id and p.visible;
  if not found or item.quantity is null or item.quantity not between 1 and least(99,selected.stock)
  then raise exception 'Verifique os itens e o estoque'; end if;
  sum_cents:=sum_cents+selected.price*item.quantity;
  snapshot:=snapshot||jsonb_build_array(jsonb_build_object('variant',selected.id,'name',selected.name,'label',selected.label,'price_cents',selected.price,'quantity',item.quantity));
 end loop;
 insert into public.orders(store_id,request_id,channel,status,buyer,total_cents,items)
 values(shop,request_key,mode,case when mode='online' then 'pending' else 'requested' end,trim(customer_name),sum_cents,snapshot)
 returning id into existing;
 return existing;
end $$;
revoke all on function public.submit_order(uuid,uuid,text,text,jsonb) from public;
grant execute on function public.submit_order(uuid,uuid,text,text,jsonb) to anon,authenticated;

create or replace function public.import_catalog_backup(shop uuid, backup_digest text, category_names text[], products jsonb)
returns boolean language plpgsql security invoker set search_path = ''
as $$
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

    perform public.save_catalog_product_offer(shop, product_id, category_id, item.name,
      item.description, item.price_cents, item.photos, identified_variants, item.sku, item.barcode, item.sale_price_cents);
    if not coalesce(item.visible, false) then
      update public.products set visible = false where store_id = shop and id = product_id;
    end if;
  end loop;

  return true;
end
$$;
revoke all on function public.import_catalog_backup(uuid,text,text[],jsonb) from public;
grant execute on function public.import_catalog_backup(uuid,text,text[],jsonb) to authenticated;
