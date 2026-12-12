-- DAD-03, PAG-01: escopo do plano base e totais por fatura/contrato.
-- Preserva formatos das RPCs e grants existentes. Não libera vendas.

-- Origem: 20261202120006_control_environment.sql
create or replace function public.control_metrics()
returns table(stores_total bigint, subscriptions_active bigint,
  paid_revenue_30d_cents bigint, paid_charges_30d bigint)
language plpgsql stable security definer set search_path=''
as $function$
begin
 if not public.is_platform_admin() then raise insufficient_privilege; end if;
 return query select
  (select count(*) from public.stores),
  (select count(*) from public.stores s join public.subscriptions b on b.store_id=s.id and b.kind='plan'
    join public.platform_billing_environment cfg on cfg.singleton=true
    where public.store_access_allowed(s.id) and b.provider_environment=cfg.environment),
  (select coalesce(sum(c.amount_cents),0)::bigint
    from public.billing_charges c
    join public.subscriptions b on b.id=c.entitlement_id and b.store_id=c.store_id
    join public.platform_billing_environment cfg on cfg.singleton=true
    where b.provider_environment=cfg.environment and c.status='paid'
      and c.observed_at between now()-interval '30 days' and now()),
  (select count(*) from public.billing_charges c
    join public.subscriptions b on b.id=c.entitlement_id and b.store_id=c.store_id
    join public.platform_billing_environment cfg on cfg.singleton=true
    where b.provider_environment=cfg.environment and c.status='paid'
      and c.observed_at between now()-interval '30 days' and now());
end $function$;

-- Origem: 20261202120006_control_environment.sql
create or replace function public.control_charges()
returns table(provider_payment_id text, store_id uuid,
  amount_cents integer, status text, due_on date)
language plpgsql stable security definer set search_path=''
as $function$
begin
 if not public.is_platform_admin() then raise insufficient_privilege; end if;
 return query
  select c.provider_payment_id,c.store_id,c.amount_cents,c.status,c.due_on
  from public.billing_charges c
  join public.subscriptions b on b.id=c.entitlement_id and b.store_id=c.store_id
  join public.platform_billing_environment cfg on cfg.singleton=true
  where b.provider_environment=cfg.environment
  order by c.due_on desc,c.provider_payment_id limit 200;
end $function$;

-- Origem: 20261202120006_control_environment.sql
create or replace function public.control_stores()
returns table(id uuid,slug text,email text,suspended_at timestamptz,
  subscription text,paid_until date)
language plpgsql stable security definer set search_path=''
as $function$
begin
 if not public.is_platform_admin() then raise insufficient_privilege; end if;
 return query
  select s.id,s.slug,u.email::text,s.suspended_at,
   case when b.provider_environment=cfg.environment then b.status
     when b.store_id is not null then 'suspended' else null end,
   b.paid_until
  from public.stores s join auth.users u on u.id=s.owner_id
  left join public.subscriptions b on b.store_id=s.id and b.kind='plan'
  left join public.platform_billing_environment cfg on cfg.singleton=true
  order by s.slug;
end $function$;

-- Origem: 20261202195000_control_analytics.sql
create or replace function public.control_store_detail(store_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare target uuid;
begin
  if not public.is_platform_admin() then raise exception 'Acesso administrativo obrigatório' using errcode='42501'; end if;
  select s.id into target from public.stores s where s.slug=store_slug;
  if target is null then return null; end if;
  return (
    select jsonb_build_object(
      'id',s.id,'slug',s.slug,'name',coalesce(nullif(s.draft->>'name',''),s.slug),'email',u.email,
      'createdAt',u.created_at,'published',s.published is not null,'suspendedAt',s.suspended_at,
      'step',s.onboarding_step,'mode',s.sales_mode,'usage',to_jsonb(a),
      'subscription',case when b.store_id is not null then jsonb_build_object('status',b.status,'paidUntil',b.paid_until,'monthlyCents',b.monthly_cents,'environment',b.provider_environment) end,
      'charges',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from (select provider_payment_id,store_id,status,due_on,amount_cents from public.billing_charges where store_id=target order by due_on desc,provider_payment_id limit 50) t),
      'events',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from (select id,store_id,actor_id,action,reason,occurred_at from public.admin_events where store_id=target order by occurred_at desc,id limit 50) t),
      'products',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from (select id,name,price_cents,sale_price_cents,visible,cardinality(photos) photos from public.products where store_id=target order by name,id limit 100) t)
    )
    from public.stores s join auth.users u on u.id=s.owner_id
    join control_private.store_usage(target) a on a.store_id=s.id
    left join public.subscriptions b on b.store_id=s.id and b.kind='plan' where s.id=target
  );
end;
$$;

-- Origem: 20261202195000_control_analytics.sql
create or replace function public.control_finance(start_on date, end_on date, charge_status text default null, search_slug text default '', page_number integer default 1)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'Acesso administrativo obrigatório' using errcode='42501'; end if;
  if start_on is null or end_on is null or start_on>end_on or end_on-start_on>366 or page_number not between 1 and 100000 then
    raise exception 'Filtro financeiro inválido' using errcode='22023';
  end if;
  return (
    with period as (
      select c.provider_payment_id,c.store_id,s.slug,c.amount_cents,c.due_on,c.status
      from public.billing_charges c join public.stores s on s.id=c.store_id
      join public.subscriptions b on b.id=c.entitlement_id and b.store_id=c.store_id
      join public.platform_billing_environment cfg on cfg.singleton=true
      where b.provider_environment=cfg.environment and c.due_on between start_on and end_on
      and (coalesce(search_slug,'')='' or strpos(lower(s.slug),lower(search_slug))>0)
    ), filtered as (
      select * from period where
        charge_status is null or
        (charge_status='late' and (status='late' or (status='pending' and due_on<(now() at time zone 'America/Sao_Paulo')::date))) or
        (charge_status='pending' and status='pending' and due_on>=(now() at time zone 'America/Sao_Paulo')::date) or
        (charge_status not in ('pending','late') and status=charge_status)
    ), page_rows as (
      select * from filtered order by due_on desc,provider_payment_id offset ((page_number-1)*30) limit 30
    )
    select jsonb_build_object(
      'paid',coalesce(sum(amount_cents) filter(where status='paid'),0),
      'pending',coalesce(sum(amount_cents) filter(where status='pending' and due_on>=(now() at time zone 'America/Sao_Paulo')::date),0),
      'late',coalesce(sum(amount_cents) filter(where status='late' or (status='pending' and due_on<(now() at time zone 'America/Sao_Paulo')::date)),0),
      'reversed',coalesce(sum(amount_cents) filter(where status='reversed'),0),
      'total',(select count(*) from filtered),
      'rows',(select coalesce(jsonb_agg(to_jsonb(p) order by p.due_on desc,p.provider_payment_id),'[]') from page_rows p)
    ) from period
  );
end;
$$;

-- Origem: 20261201214539_choose_plan_during_checkout.sql
create or replace function public.choose_store_sales_mode(shop uuid, mode text)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if not public.owns_store(shop) then
    raise exception 'Loja indisponível';
  end if;
  if mode not in ('catalog', 'storefront') then
    raise exception 'Modalidade inválida';
  end if;
  if exists (
    select 1 from public.subscriptions b
    where b.store_id=shop and b.kind='plan' and (
      b.provider_id is not null or b.paid_until is not null
      or b.status<>'pending' or b.canceled_at is not null
      or b.creating_since is not null or b.customer_creating_since is not null
    )
  ) or exists (
    select 1 from public.billing_charges c where c.store_id=shop
  ) then
    raise exception 'Assinatura iniciada: alteração de plano requer suporte';
  end if;
  update public.stores set sales_mode=mode
  where id=shop and published is null and suspended_at is null
    and onboarding_step<=6;
  if not found then
    raise exception 'Plano não pode ser alterado após a publicação';
  end if;
end $$;

-- Origem: 20261202120008_paid_regularization.sql
create or replace function public.prepare_unlinked_store_for_payment(shop uuid)
returns void language plpgsql security definer set search_path=''
as $function$
declare
  active_subscription public.subscriptions%rowtype;
  mode text;
begin
  if not public.owns_store(shop) then raise insufficient_privilege; end if;
  select environment into mode from public.platform_billing_environment
    where singleton=true;
  if mode is distinct from 'production' then
    raise exception 'A cobrança comercial não está configurada';
  end if;
  if not exists(
    select 1 from public.stores
    where id=shop and suspended_at is null and sales_mode='catalog'
  ) then raise exception 'Esta loja não pode regularizar assinatura automaticamente'; end if;

  select * into active_subscription from public.subscriptions
    where store_id=shop and kind='plan' for update;
  if not found or active_subscription.provider_id is not null
      or active_subscription.customer_ref is not null
      or active_subscription.canceled_at is not null
      or active_subscription.creating_since is not null
      or active_subscription.customer_creating_since is not null
      or active_subscription.status not in ('active','suspended','pending')
      or exists(select 1 from public.billing_charges where store_id=shop)
  then raise exception 'Histórico financeiro existente: regularização requer suporte'; end if;

  if active_subscription.status='pending' and active_subscription.paid_until is null
     and active_subscription.provider_environment='production' then return; end if;

  update public.subscriptions
    set status='pending',paid_until=null,provider_environment='production'
    where store_id=shop and kind='plan';
  insert into public.admin_events(actor_id,store_id,action,reason)
    values((select auth.uid()),shop,'owner_payment_regularization',
      'Titular solicitou cobrança real para registro sem vínculo Asaas; dados da loja preservados');
end $function$;
