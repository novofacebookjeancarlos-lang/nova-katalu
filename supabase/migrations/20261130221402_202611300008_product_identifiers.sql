alter table public.products
  add column sku text check (length(sku) <= 120),
  add column barcode text check (length(barcode) <= 120);

alter table public.variants
  add column sku text check (length(sku) <= 120);

create function public.save_catalog_product_details(
  shop uuid, product uuid, category uuid, product_name text, product_description text,
  product_price integer, photo_urls text[], options jsonb, product_sku text, product_barcode text
) returns void language plpgsql security invoker set search_path = ''
as $$
begin
  perform public.save_catalog_product(shop, product, category, product_name, product_description,
    product_price, photo_urls, options);

  update public.products
  set sku = nullif(trim(product_sku), ''), barcode = nullif(trim(product_barcode), '')
  where id = product and store_id = shop;

  update public.variants variant
  set sku = nullif(trim(option.sku), '')
  from jsonb_to_recordset(options) as option(id uuid, sku text)
  where variant.id = option.id and variant.product_id = product and variant.store_id = shop;
end
$$;

revoke all on function public.save_catalog_product_details(uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text) from public;
grant execute on function public.save_catalog_product_details(uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text) to authenticated;

create table public.stock_adjustments (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id),
  variant_id uuid not null,
  delta integer not null check (delta <> 0),
  balance integer not null check (balance >= 0),
  reason text not null check (length(trim(reason)) between 1 and 160),
  created_at timestamptz not null default now()
);

alter table public.stock_adjustments enable row level security;
create policy stock_adjustments_read on public.stock_adjustments for select to authenticated
  using (public.owns_store(store_id));
grant select on public.stock_adjustments to authenticated;

create function public.adjust_catalog_stock(shop uuid, variation uuid, quantity integer, reason text)
returns integer language plpgsql security definer set search_path = ''
as $$
declare balance integer;
begin
  if not public.owns_store(shop) then raise exception 'Loja indisponível'; end if;
  if quantity is null or quantity = 0 or reason is null or length(trim(reason)) not between 1 and 160
    then raise exception 'Informe quantidade e motivo'; end if;

  update public.variants set stock = stock + quantity
  where id = variation and store_id = shop and stock::bigint + quantity between 0 and 2147483647
  returning stock into balance;

  if not found then raise exception 'Variação indisponível ou saldo insuficiente'; end if;
  insert into public.stock_adjustments(store_id, variant_id, delta, balance, reason)
  values (shop, variation, quantity, balance, trim(reason));
  return balance;
end
$$;

revoke all on function public.adjust_catalog_stock(uuid,uuid,integer,text) from public;
grant execute on function public.adjust_catalog_stock(uuid,uuid,integer,text) to authenticated;
