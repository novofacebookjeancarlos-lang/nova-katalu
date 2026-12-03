-- DAD-01/03, SEG-02: single, exclusive hostname per shop; no public DB lookups by hostname.
create table public.store_custom_domains(
  store_id uuid primary key references public.stores(id) on delete restrict,
  hostname text not null unique check(length(hostname) between 5 and 253 and hostname=lower(hostname)
    and hostname ~ '^(www|loja)\.[a-z0-9][a-z0-9.-]+[a-z0-9]$'),
  cloudflare_id text unique,
  creation_started_at timestamptz,
  hostname_status text not null default 'pending',
  ssl_status text not null default 'pending',
  dns_ready boolean not null default false,
  dns_checked_at timestamptz,
  details jsonb not null default '{}'::jsonb,
  detached_at timestamptz,
  route_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.store_custom_domains enable row level security;
revoke all on public.store_custom_domains from public,anon,authenticated;
grant select,insert,update,delete on public.store_custom_domains to service_role;
create index custom_domains_route_refresh on public.store_custom_domains(route_synced_at nulls first)
  where cloudflare_id is not null;

create function public.reserve_custom_domain(shop uuid,host text)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if not public.upgrade_entitlement_allowed(shop,'domain') then raise exception 'Upgrade indisponível'; end if;
  insert into public.store_custom_domains(store_id,hostname) values(shop,host)
    on conflict(store_id) do nothing;
  if not exists(select 1 from public.store_custom_domains where store_id=shop and hostname=host)
    then raise exception 'Já existe domínio reservado para esta loja'; end if;
end $$;
revoke all on function public.reserve_custom_domain(uuid,text) from public,anon,authenticated;
grant execute on function public.reserve_custom_domain(uuid,text) to service_role;

-- Materialization is called by authenticated administration and reconciliation, not by visitors.
-- Expiry at the end of financial coverage is enforced by the edge record as well as in SQL.
create function public.custom_domain_route_snapshot(shop uuid)
returns jsonb language sql stable security definer set search_path=''
as $$
  select jsonb_build_object('host',d.hostname,'slug',s.slug,'storeId',s.id,
    'active',d.detached_at is null and d.cloudflare_id is not null
      and d.hostname_status='active' and d.ssl_status='active' and d.dns_ready
      and d.dns_checked_at>now()-interval '24 hours'
      and s.published is not null and public.upgrade_entitlement_allowed(s.id,'domain'),
    'validUntil',least(
      now()+interval '20 minutes',
      ((b.paid_until+1)::timestamp at time zone 'America/Sao_Paulo'),
      coalesce(greatest(
        (select max((case when u.cancel_at_period_end then u.paid_until else greatest(u.paid_until,u.grace_until) end+1)::timestamp at time zone 'America/Sao_Paulo')
         from public.subscriptions u where u.store_id=s.id and u.kind='domain' and u.status in ('active','late') and u.canceled_at is null
          and u.provider_environment=cfg.environment),
        (select p.expires_at from public.store_addon_pilots p where p.store_id=s.id and p.kind='domain')
      ),now())
    ))
  from public.store_custom_domains d join public.stores s on s.id=d.store_id
  left join public.subscriptions b on b.store_id=s.id and b.kind='plan'
  join public.platform_billing_environment cfg on cfg.singleton=true
  where d.store_id=shop
$$;
revoke all on function public.custom_domain_route_snapshot(uuid) from public,anon,authenticated;
grant execute on function public.custom_domain_route_snapshot(uuid) to service_role;
