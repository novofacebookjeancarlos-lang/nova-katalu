alter table public.customers add constraint customers_store_id_key unique (store_id, id);
alter table public.orders add column customer_id uuid;
alter table public.orders add constraint orders_customer_store_fk
  foreign key (store_id, customer_id) references public.customers(store_id, id) on delete set null (customer_id);
create index orders_customer_lookup on public.orders(store_id, customer_id) where customer_id is not null;
grant update (customer_id) on public.orders to authenticated;
create policy orders_update_customer on public.orders for update to authenticated
  using (public.owns_store(store_id)) with check (public.owns_store(store_id));

alter table public.products add column cost_cents integer check (cost_cents >= 0);
alter table public.orders add column cost_total_cents bigint check (cost_total_cents >= 0);

create function public.capture_order_cost() returns trigger
language plpgsql set search_path = ''
as $$
begin
  select case when count(*) > 0 and count(*) = count(p.cost_cents)
    then sum(line.quantity::bigint * p.cost_cents) end
  into new.cost_total_cents
  from jsonb_to_recordset(new.items) as line(variant uuid, quantity integer)
  left join public.variants v on v.store_id = new.store_id and v.id = line.variant
  left join public.products p on p.store_id = v.store_id and p.id = v.product_id;
  return new;
end
$$;
revoke all on function public.capture_order_cost() from public;
create trigger orders_capture_cost before insert on public.orders
  for each row execute function public.capture_order_cost();

create function public.save_catalog_product_cost(
  shop uuid, product uuid, category uuid, product_name text, product_description text,
  product_price integer, photo_urls text[], options jsonb, product_sku text, product_barcode text,
  promotional_price integer, product_cost integer
) returns void language plpgsql security invoker set search_path = ''
as $$
begin
  perform public.save_catalog_product_offer(shop, product, category, product_name, product_description,
    product_price, photo_urls, options, product_sku, product_barcode, promotional_price);
  update public.products set cost_cents = product_cost where id = product and store_id = shop;
end
$$;
revoke all on function public.save_catalog_product_cost(uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer) from public;
grant execute on function public.save_catalog_product_cost(uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer) to authenticated;

create function public.sales_margin(shop uuid, period_days integer)
returns table(channel text, order_count bigint, total_cents bigint, cost_cents bigint, gross_margin_cents bigint, missing_cost_count bigint)
language sql stable security invoker set search_path = ''
as $$
  select o.channel, count(*), sum(o.total_cents)::bigint, sum(o.cost_total_cents)::bigint,
    sum(o.total_cents - o.cost_total_cents)::bigint, count(*) filter (where o.cost_total_cents is null)
  from public.orders o
  where public.owns_store(shop) and o.store_id = shop and period_days in (7, 30, 90)
    and (o.status = 'paid' or (o.channel = 'whatsapp' and o.status = 'requested' and o.confirmed_at is not null))
    and coalesce(o.confirmed_at, o.created_at) >= now() - make_interval(days => period_days)
  group by o.channel
$$;
revoke all on function public.sales_margin(uuid,integer) from public;
grant execute on function public.sales_margin(uuid,integer) to authenticated;
