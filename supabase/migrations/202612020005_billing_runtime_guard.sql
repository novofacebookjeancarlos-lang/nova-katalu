-- Assinaturas Sandbox NÃO liberam lojas quando a operação financeira muda para Produção.
-- PAG-01 / SEG-04. Mudar o modo exige operação assistida depois da homologação.
create table public.platform_billing_environment (
  singleton boolean primary key default true check (singleton),
  environment text not null default 'sandbox' check (environment in ('sandbox','production')),
  switched_at timestamptz
);
insert into public.platform_billing_environment(singleton,environment) values(true,'sandbox');
alter table public.platform_billing_environment enable row level security;
revoke all on public.platform_billing_environment from anon,authenticated;
grant select,update on public.platform_billing_environment to service_role;

create or replace function public.store_access_allowed(shop uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
  select exists(
    select 1 from public.stores s where s.id=shop and s.suspended_at is null
      and (
        exists(select 1 from public.subscriptions b
          where b.store_id=s.id and b.status='active'
            and b.provider_environment=(
              select cfg.environment from public.platform_billing_environment cfg
              where cfg.singleton=true
            )
            and b.paid_until >= (now() at time zone 'America/Sao_Paulo')::date)
        or (s.sales_mode='catalog' and exists(
          select 1 from public.beta_access_grants g
          where g.store_id=s.id and g.owner_id=s.owner_id
            and g.revoked_at is null and g.valid_from<=now() and g.valid_until>now()
        ))
      )
  )
$function$;
revoke all on function public.store_access_allowed(uuid) from public;
