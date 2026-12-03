-- DAD-03, ARQ-06: cutover para um único ledger com vários contratos por loja.
-- As consultas do plano e os relatórios já foram delimitados nas migrações anteriores.
-- O catálogo continua com todas as flags desligadas.
alter table public.billing_charges drop constraint billing_charges_store_id_fkey;
-- Retain compatibility with the published Worker upsert(store_id) until a separate commercial cutover.
create unique index subscriptions_legacy_store_unique on public.subscriptions(store_id);
alter table public.subscriptions drop constraint subscriptions_pkey;
alter table public.subscriptions add constraint subscriptions_pkey primary key(id);
alter table public.subscriptions drop constraint subscriptions_id_unique;
create unique index subscriptions_one_base_plan
  on public.subscriptions(store_id) where kind='plan';
create unique index subscriptions_one_open_upgrade
  on public.subscriptions(store_id,kind) where kind<>'plan' and status<>'canceled';
create index subscriptions_store_kind_idx on public.subscriptions(store_id,kind);
alter table public.subscriptions
  add column first_due_on date,
  add column billing_anchor_day smallint,
  add column grace_until date,
  add constraint subscriptions_upgrade_terms_check check(
    kind='plan' or
    (first_due_on is not null and billing_anchor_day is not null
     and billing_anchor_day between 1 and 31
     and billing_anchor_day=extract(day from first_due_on)
     and customer_ref is not null)
  );
alter table public.subscriptions drop constraint subscriptions_plan_only_until_cutover;
create index subscriptions_upgrade_expiry_idx
  on public.subscriptions(provider_environment,paid_until)
  where kind<>'plan' and status in ('active','late');

-- A criação do plano continua idempotente, agora sem pressupor PK por loja.
-- Chamado somente pelo servidor depois de autenticar o titular e calcular o preço.
create function public.ensure_plan_contract(shop uuid, amount integer)
returns void language sql security invoker set search_path=''
as $function$
  insert into public.subscriptions(store_id,kind,monthly_cents)
  values(shop,'plan',amount)
  on conflict(store_id) where kind='plan' do nothing;
$function$;
revoke all on function public.ensure_plan_contract(uuid,integer) from public,anon,authenticated;
grant execute on function public.ensure_plan_contract(uuid,integer) to service_role;

-- Flag funcional independente de contratação pública.
alter table public.addon_catalog add column feature_enabled boolean not null default false;
alter table public.addon_catalog add constraint addon_catalog_sale_feature_check
  check(not public_sale_enabled or feature_enabled);

-- Pilotos são explícitos e temporários, não pagamentos artificiais.
create table public.store_addon_pilots (
  store_id uuid not null references public.stores(id) on delete cascade,
  kind text not null references public.addon_catalog(kind),
  expires_at timestamptz not null,
  granted_by uuid not null references auth.users(id),
  reason text not null check(length(trim(reason))>0),
  created_at timestamptz not null default now(),
  primary key(store_id,kind)
);
create index store_addon_pilots_kind_idx on public.store_addon_pilots(kind);
create index store_addon_pilots_actor_idx on public.store_addon_pilots(granted_by);
alter table public.store_addon_pilots enable row level security;
revoke all on public.store_addon_pilots from public,anon,authenticated;
grant select on public.store_addon_pilots to authenticated;
grant select,insert,update,delete on public.store_addon_pilots to service_role;
create policy store_addon_pilots_read on public.store_addon_pilots
  for select to authenticated using(
    (select public.is_platform_admin())
  );

-- A liberação é privada: base elegível, flag e direito pago ou piloto explícito.
create function public.upgrade_entitlement_allowed(shop uuid, requested_kind text)
returns boolean language sql stable security definer set search_path=''
as $function$
  select public.store_access_allowed(shop) and exists(
    select 1 from public.addon_catalog a
    where a.kind=requested_kind and a.feature_enabled
    and (
      exists(select 1 from public.store_addon_pilots p
             where p.store_id=shop and p.kind=a.kind and p.expires_at>now())
      or exists(
        select 1 from public.subscriptions s
        join public.platform_billing_environment cfg on cfg.singleton=true
        where s.store_id=shop and s.kind=a.kind
          and s.provider_environment=cfg.environment and s.provider_id is not null
          and s.canceled_at is null and s.status in ('active','late')
          and exists(select 1 from public.billing_charges c
                     where c.entitlement_id=s.id and c.store_id=shop and c.status='paid')
          and (
            s.paid_until >= (now() at time zone 'America/Sao_Paulo')::date
            or (
              not s.cancel_at_period_end and s.renewal_due_on=s.paid_until+1
              and s.grace_until=s.renewal_due_on+3
              and s.grace_until >= (now() at time zone 'America/Sao_Paulo')::date
            )
          )
      )
    )
  );
$function$;
revoke all on function public.upgrade_entitlement_allowed(uuid,text) from public,anon,authenticated;
grant execute on function public.upgrade_entitlement_allowed(uuid,text) to service_role;

-- Reserva atômica de contrato local. A chave externa será derivada do ID
-- estável; esta função NÃO cria assinatura no provedor nem concede acesso.
create function public.reserve_upgrade_contract(shop uuid, requested_kind text)
returns uuid language plpgsql security definer set search_path=''
as $function$
declare price integer; base public.subscriptions%rowtype; contract uuid;
  today date:=(now() at time zone 'America/Sao_Paulo')::date;
begin
  if to_regclass('public.subscriptions_legacy_store_unique') is not null then raise exception 'Upgrade indisponível até liberação da cobrança'; end if;
  select * into base from public.subscriptions
    where store_id=shop and kind='plan' for update;
  if not found or not public.store_access_allowed(shop)
      or base.customer_ref is null or base.customer_ref !~ '^cus_[a-zA-Z0-9_]+$'
      or base.canceled_at is not null then
    raise exception 'Plano base não elegível';
  end if;
  select monthly_cents into price from public.addon_catalog
    where kind=requested_kind and feature_enabled and public_sale_enabled for share;
  if not found or price is null then raise exception 'Upgrade indisponível'; end if;
  insert into public.subscriptions(store_id,kind,monthly_cents,provider_environment,
    customer_ref,first_due_on,billing_anchor_day,renewal_due_on,status)
  values(shop,requested_kind,price,base.provider_environment,base.customer_ref,
    today,extract(day from today)::smallint,today,'pending')
  on conflict(store_id,kind) where kind<>'plan' and status<>'canceled' do nothing;
  select id into contract from public.subscriptions
    where store_id=shop and kind=requested_kind and status<>'canceled'
      and provider_environment=base.provider_environment and customer_ref=base.customer_ref;
  if contract is null then raise exception 'Contrato em conciliação'; end if;
  return contract;
end $function$;
revoke all on function public.reserve_upgrade_contract(uuid,text) from public,anon,authenticated;
grant execute on function public.reserve_upgrade_contract(uuid,text) to service_role;
