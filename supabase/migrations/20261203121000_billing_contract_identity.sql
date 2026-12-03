-- ARQ-07, DAD-03/04, PAG-01: expandir o ledger existente sem apagar histórico.
-- O bloqueio plan_only permanece até checkout, Control, RLS e todos os
-- consumidores estarem prontos. Não é uma migração de ativação comercial.
alter table public.subscriptions
  add column id uuid not null default gen_random_uuid(),
  add column kind text not null default 'plan',
  add column currency text not null default 'BRL',
  add column cycle text not null default 'MONTHLY',
  add column renewal_due_on date,
  add column cancel_at_period_end boolean not null default false,
  add constraint subscriptions_id_unique unique(id),
  add constraint subscriptions_id_store_unique unique(id,store_id),
  add constraint subscriptions_kind_check
    check(kind in ('plan','domain','bulk_ai','google_feed','erp_export')),
  add constraint subscriptions_currency_check check(currency='BRL'),
  add constraint subscriptions_cycle_check check(cycle='MONTHLY'),
  add constraint subscriptions_plan_only_until_cutover check(kind='plan');

-- Uma fatura deve pertencer a um contrato da MESMA loja. O FK antigo só
-- será retirado no cutover, junto à chave primária por loja.
alter table public.billing_charges add column entitlement_id uuid;
update public.billing_charges c set entitlement_id=s.id
  from public.subscriptions s where s.store_id=c.store_id;
alter table public.billing_charges
  alter column entitlement_id set not null,
  add constraint billing_charges_entitlement_store_fkey
    foreign key(entitlement_id,store_id) references public.subscriptions(id,store_id);
create index billing_charges_entitlement_due_idx
  on public.billing_charges(entitlement_id,due_on);

-- Catálogo comercial separado do preço histórico de cada contrato.
-- Nenhuma compra pública ou piloto habilitado por padrão.
create table public.addon_catalog (
  kind text primary key check(kind in ('domain','bulk_ai','google_feed','erp_export')),
  name text not null,
  monthly_cents integer check(monthly_cents>0),
  public_sale_enabled boolean not null default false,
  constraint addon_catalog_sale_price_check
    check(not public_sale_enabled or monthly_cents is not null)
);
insert into public.addon_catalog(kind,name,monthly_cents) values
  ('domain','Domínio próprio',499),
  ('bulk_ai','IA em lote',null),
  ('google_feed','Google Shopping',null),
  ('erp_export','ERP e Contador',null);
alter table public.addon_catalog enable row level security;
revoke all on public.addon_catalog from public,anon,authenticated;
grant select on public.addon_catalog to authenticated;
grant select,insert,update,delete on public.addon_catalog to service_role;
create policy addon_catalog_authenticated_read on public.addon_catalog
  for select to authenticated using(true);

-- Mesmo RPC, mesmas permissões e política do plano base. O ledger passa
-- a calcular a cobertura pelo contrato, não somando pagamentos de lojas.
create or replace function public.apply_billing_snapshot(
 event_key text, subscription_key text, payment_key text, amount integer,
 due date, outcome text, observation timestamptz
) returns boolean language plpgsql security definer set search_path=''
as $function$
declare shop uuid; entitlement uuid; coverage date; expected integer;
begin
 select s.store_id,s.id,s.monthly_cents into shop,entitlement,expected
 from public.subscriptions s where s.provider_id=subscription_key for update;
 if entitlement is null or amount is distinct from expected
    or payment_key is null or event_key is null or due is null
    or observation is null or outcome is null
    or outcome not in ('pending','paid','late','reversed','canceled') then
   return false;
 end if;
 if exists(select 1 from public.billing_charges c
   where c.provider_payment_id=payment_key
   and (c.entitlement_id<>entitlement or c.store_id<>shop or c.amount_cents<>amount))
 then return false; end if;

 insert into public.billing_events(event_id,provider_payment_id)
 values(event_key,payment_key) on conflict do nothing;
 if not found then
   return exists(select 1 from public.billing_events e
     join public.billing_charges c on c.provider_payment_id=e.provider_payment_id
     where e.event_id=event_key and e.provider_payment_id=payment_key
       and c.entitlement_id=entitlement);
 end if;

 insert into public.billing_charges as charge
   (provider_payment_id,store_id,amount_cents,due_on,status,observed_at,entitlement_id)
 values(payment_key,shop,amount,due,outcome,observation,entitlement)
 on conflict(provider_payment_id) do update
 set status=excluded.status, observed_at=excluded.observed_at
 where charge.entitlement_id=excluded.entitlement_id
   and charge.store_id=excluded.store_id
   and charge.amount_cents=excluded.amount_cents
   and charge.observed_at<=excluded.observed_at
   and (charge.status not in ('paid','reversed')
        or excluded.status='reversed'
        or (charge.status='paid' and excluded.status='paid'));

 -- Também cobre corrida entre dois contratos tentando usar o mesmo ID.
 -- Exceção reverte o evento em vez de marcar uma cobrança alheia como processada.
 if not exists(select 1 from public.billing_charges c
   where c.provider_payment_id=payment_key and c.entitlement_id=entitlement
     and c.store_id=shop and c.amount_cents=amount)
 then raise exception 'Cobrança pertence a outro contrato'; end if;

 select max((c.due_on + interval '1 month')::date - 1)
 into coverage from public.billing_charges c
 where c.entitlement_id=entitlement and c.status='paid';
 update public.subscriptions set paid_until=coverage,status=case
  when canceled_at is not null then 'canceled'
  when coverage >= (now() at time zone 'America/Sao_Paulo')::date then 'active'
  when coverage is not null then 'suspended'
  when exists(select 1 from public.billing_charges c
              where c.entitlement_id=entitlement and c.status='late') then 'late'
  else 'pending' end
 where id=entitlement;
 return true;
end $function$;
revoke all on function public.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz)
  from public,anon,authenticated;
grant execute on function public.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz)
  to service_role;

-- O acesso base exige a fatura do contrato base, não qualquer fatura da loja.
create or replace function public.store_access_allowed(shop uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
  select exists(
    select 1 from public.stores s
    join public.subscriptions b on b.store_id=s.id and b.kind='plan'
    join public.platform_billing_environment cfg on cfg.singleton=true
    where s.id=shop and s.suspended_at is null
      and b.status='active' and b.provider_id is not null
      and b.provider_environment=cfg.environment
      and b.paid_until >= (now() at time zone 'America/Sao_Paulo')::date
      and exists (
        select 1 from public.billing_charges c
        where c.entitlement_id=b.id and c.store_id=s.id and c.status='paid'
          and ((c.due_on + interval '1 month')::date - 1)
            >= (now() at time zone 'America/Sao_Paulo')::date
      )
  )
$function$;
revoke all on function public.store_access_allowed(uuid) from public,anon,authenticated;
