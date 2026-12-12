create table public.customers (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id),
  name text not null check (length(trim(name)) between 1 and 120),
  phone text check (phone ~ '^[0-9]{10,15}$'),
  email text check (length(email) <= 254),
  created_at timestamptz not null default now(),
  unique (store_id, phone)
);
create index customers_store_name on public.customers(store_id, name);
alter table public.customers enable row level security;

create policy customers_read on public.customers for select to authenticated using (public.owns_store(store_id));
create policy customers_create on public.customers for insert to authenticated with check (public.owns_store(store_id));
create policy customers_edit on public.customers for update to authenticated
  using (public.owns_store(store_id)) with check (public.owns_store(store_id));
create policy customers_remove on public.customers for delete to authenticated using (public.owns_store(store_id));
grant select, delete on public.customers to authenticated;
grant insert (store_id, name, phone, email), update (name, phone, email) on public.customers to authenticated;

create function public.sales_summary(shop uuid, period_days integer)
returns table(channel text, order_count bigint, total_cents bigint)
language sql stable security invoker set search_path = ''
as $$
  select o.channel, count(*), sum(o.total_cents)::bigint
  from public.orders o
  where public.owns_store(shop) and o.store_id = shop
    and period_days in (7, 30, 90)
    and (
      o.status = 'paid'
      or (o.channel = 'whatsapp' and o.status = 'requested' and o.confirmed_at is not null)
    )
    and coalesce(o.confirmed_at, o.created_at) >= now() - make_interval(days => period_days)
  group by o.channel
$$;
revoke all on function public.sales_summary(uuid,integer) from public;
grant execute on function public.sales_summary(uuid,integer) to authenticated;
