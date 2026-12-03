-- Persist only verified quote data and one shipment per paid order in this first phase.
alter table public.storefront_shipping_quotes add column origin_cep text check(origin_cep is null or origin_cep ~ '^[0-9]{8}$'),
  add column package_snapshot jsonb not null default '[]'::jsonb check(jsonb_typeof(package_snapshot)='array');
create table public.storefront_shipments (
  order_id uuid primary key, store_id uuid not null,
  provider_id text unique check(provider_id is null or provider_id ~ '^[0-9a-fA-F-]{36}$'),
  provider_account_id text not null, environment text not null check(environment in ('sandbox','production')),
  status text not null default 'creating' check(status in ('creating','cart','paid','generated','posted','delivered','cancelled','review')),
  pending_action text check(pending_action in ('create','buy','generate','cancel')),
  provider_status text, price_cents integer check(price_cents>=0), tracking text,
  updated_at timestamptz not null default now(), created_at timestamptz not null default now(),
  foreign key(store_id,order_id) references public.orders(store_id,id)
);
create index storefront_shipments_store on public.storefront_shipments(store_id,created_at desc);
alter table public.storefront_shipments enable row level security;
revoke all on public.storefront_shipments from public,anon,authenticated;
grant all on public.storefront_shipments to service_role;

-- Marker for the release pipeline, independent of the existing Asaas marker.
-- Public version only: no merchant data, credentials or runtime settings.
create function public.katalu_commerce_release_marker()
returns text language sql immutable security invoker set search_path='' as $$
  select 'commerce-20261203130001'::text
$$;
revoke all on function public.katalu_commerce_release_marker() from public,anon,authenticated;
grant execute on function public.katalu_commerce_release_marker() to anon,authenticated,service_role;
