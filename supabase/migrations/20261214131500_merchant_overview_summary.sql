-- Read the same merchant metrics over the complete history without sending order items.
create function public.merchant_overview_summary(shop uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  first_day date := (now() at time zone 'America/Sao_Paulo')::date - 29;
  result jsonb;
begin
  if not coalesce(public.merchant_paid_access(shop), false) then
    raise exception 'MERCHANT_OVERVIEW_ACCESS_DENIED' using errcode = '42501';
  end if;

  with totals as (
    select count(*) as orders,
      count(*) filter (where status = 'requested' and confirmed_at is null) as pending,
      count(*) filter (where status = 'paid' or (status = 'requested' and confirmed_at is not null)) as sold,
      coalesce(sum(total_cents) filter (
        where status = 'paid' or (status = 'requested' and confirmed_at is not null)
      ), 0) as revenue
    from public.orders where store_id = shop
  ), daily as (
    select (coalesce(confirmed_at, created_at) at time zone 'America/Sao_Paulo')::date as day,
      sum(total_cents) as value, count(*) as count
    from public.orders
    where store_id = shop
      and (status = 'paid' or (status = 'requested' and confirmed_at is not null))
      and coalesce(confirmed_at, created_at) >= (first_day::timestamp at time zone 'America/Sao_Paulo')
      and coalesce(confirmed_at, created_at) < ((first_day + 30)::timestamp at time zone 'America/Sao_Paulo')
    group by 1
  ), recent as (
    select id, order_code, status, buyer, total_cents, created_at, confirmed_at
    from public.orders where store_id = shop
    order by created_at desc, id desc limit 6
  ), catalog_size as (
    select count(*) as products, count(*) filter (where visible) as visible
    from public.products where store_id = shop
  ), featured as (
    select p.id, p.name, coalesce(p.photos[1], (
      select v.photo from public.variants v where v.store_id = shop and v.product_id = p.id
      and v.photo is not null order by v.label, v.id limit 1
    )) as photo
    from public.products p where p.store_id = shop and p.visible
    order by p.id limit 3
  )
  select jsonb_build_object(
    'orders', totals.orders, 'pending', totals.pending, 'sold', totals.sold, 'revenue', totals.revenue,
    'products', catalog_size.products, 'visible', catalog_size.visible,
    'categories', (select count(*) from public.categories where store_id = shop),
    'daily', coalesce((select jsonb_agg(to_jsonb(daily) order by day) from daily), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(to_jsonb(recent) order by created_at desc, id desc) from recent), '[]'::jsonb),
    'featured', coalesce((select jsonb_agg(to_jsonb(featured) order by id) from featured), '[]'::jsonb)
  ) into result from totals cross join catalog_size;
  return result;
end;
$$;

revoke all on function public.merchant_overview_summary(uuid) from public, anon, authenticated, service_role;
grant execute on function public.merchant_overview_summary(uuid) to authenticated;
