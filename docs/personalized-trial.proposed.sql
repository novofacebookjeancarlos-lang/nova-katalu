-- CANDIDATO: instalar somente em banco de homologação após personalized-checkout.
-- Cortesia distinta de pagamento. Campanha desligada e zero vagas por padrão.
begin;
create table public.personalized_trial_campaign (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,
  max_grants integer not null default 0 check(max_grants between 0 and 100000),
  eligible_from timestamptz not null default now()
);
insert into public.personalized_trial_campaign(singleton) values(true);
create table public.personalized_trials (
  store_id uuid primary key references public.stores(id),
  actor_id uuid not null unique references auth.users(id),
  contract_id uuid not null unique,
  terms_id uuid not null,
  started_at timestamptz not null,
  ends_at timestamptz not null,
  first_due_on date not null,
  revoked_at timestamptz,
  foreign key(terms_id,contract_id,store_id) references public.personalized_contract_terms(id,contract_id,store_id),
  check(ends_at=started_at+interval '720 hours'),
  check(first_due_on=(ends_at at time zone 'America/Sao_Paulo')::date)
);
alter table public.personalized_trial_campaign enable row level security;
alter table public.personalized_trials enable row level security;
revoke all on public.personalized_trial_campaign,public.personalized_trials from public,anon,authenticated,service_role;
grant select on public.personalized_trial_campaign,public.personalized_trials to service_role;
grant select on public.personalized_trials to authenticated;
create policy trial_owner_read on public.personalized_trials for select to authenticated using(public.has_store_role(store_id,array['owner']::text[]));

-- Reserva atômica da cortesia e snapshot. Sem chamada Asaas nem fatura R$0.
create function public.start_personalized_trial(shop uuid,actor uuid,quote jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg public.personalized_trial_campaign%rowtype; trial public.personalized_trials%rowtype;
  s public.subscriptions%rowtype; t public.personalized_contract_terms%rowtype;
  chosen uuid; start_time timestamptz:=now(); end_time timestamptz:=now()+interval '720 hours'; due date;
begin
  if shop is null or actor is null or jsonb_typeof(quote) is distinct from 'object' or quote->>'kind' is distinct from 'plan'
    or not exists(select 1 from public.platform_billing_environment where singleton=true and environment='sandbox')
    then raise exception 'Cortesia indisponível'; end if;
  -- Serialização global apenas na admissão; impede exceder a quantidade de vagas.
  select * into cfg from public.personalized_trial_campaign where singleton=true for update;
  if not found then raise exception 'Campanha indisponível'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(shop::text,52713));
  if not exists(select 1 from public.stores st join auth.users u on u.id=st.owner_id
    where st.id=shop and st.owner_id=actor and st.onboarding_step>=6 and st.suspended_at is null
      and u.email_confirmed_at is not null) then raise exception 'Loja indisponível'; end if;
  select * into trial from public.personalized_trials x where x.store_id=shop and x.actor_id=actor;
  if found then
    select * into t from public.personalized_contract_terms x where x.id=trial.terms_id;
    if not (to_jsonb(t) @> quote) then raise exception 'Cortesia já iniciada com outro plano'; end if;
    return jsonb_build_object('startedAt',trial.started_at,'endsAt',trial.ends_at,'firstDueOn',trial.first_due_on,'monthlyCents',t.monthly_cents);
  end if;
  if not cfg.enabled or (select count(*) from public.personalized_trials)>=cfg.max_grants
    or not exists(select 1 from auth.users u where u.id=actor and u.created_at>=cfg.eligible_from)
    or exists(select 1 from public.personalized_trials x where x.actor_id=actor)
    then raise exception 'Vagas de cortesia indisponíveis'; end if;
  -- Não converter pagantes, clientes anteriores ou cobranças iniciadas em teste grátis.
  if exists(select 1 from public.subscriptions x where x.store_id=shop and (x.provider_id is not null
    or x.customer_ref is not null or x.paid_until is not null or x.creating_since is not null
    or x.customer_creating_since is not null or x.status<>'pending'))
    or exists(select 1 from public.billing_charges x where x.store_id=shop)
    then raise exception 'Contrato anterior preservado'; end if;
  chosen:=public.reserve_personalized_initial(shop,actor,quote);
  select terms.* into t from public.personalized_contract_state st join public.personalized_contract_terms terms
    on terms.id=st.pending_terms_id where st.contract_id=chosen and st.store_id=shop;
  if not found or not (to_jsonb(t) @> quote) then raise exception 'Termos indisponíveis'; end if;
  due:=(end_time at time zone 'America/Sao_Paulo')::date;
  update public.subscriptions set first_due_on=due,billing_anchor_day=extract(day from due)::smallint,renewal_due_on=due where id=chosen;
  insert into public.personalized_trials(store_id,actor_id,contract_id,terms_id,started_at,ends_at,first_due_on)
    values(shop,actor,chosen,t.id,start_time,end_time,due);
  perform personalized_private.initialize_catalog_usage(shop,false);
  return jsonb_build_object('startedAt',start_time,'endsAt',end_time,'firstDueOn',due,'monthlyCents',t.monthly_cents);
end $$;
revoke all on function public.start_personalized_trial(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.start_personalized_trial(uuid,uuid,jsonb) to service_role;

-- Autorização separada, não representa dinheiro recebido e não altera o ledger.
-- Consumidores da autorização ainda devem ser integrados antes de qualquer campanha.
create function public.personalized_trial_access(shop uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.personalized_trials tr join public.stores st on st.id=tr.store_id
   join public.subscriptions s on s.id=tr.contract_id and s.store_id=tr.store_id and s.kind='plan'
   join public.platform_billing_environment cfg on cfg.singleton=true and cfg.environment=s.provider_environment
   where tr.store_id=shop and st.suspended_at is null and tr.actor_id=st.owner_id
   and tr.revoked_at is null and tr.started_at<=now() and tr.ends_at>now()
   and s.canceled_at is null and not s.cancel_at_period_end and s.status in ('pending','active'))
$$;
revoke all on function public.personalized_trial_access(uuid) from public,anon,authenticated;
grant execute on function public.personalized_trial_access(uuid) to service_role;
-- Mesmo predicado de acesso pago da fundação multi-contrato; acrescenta cortesia explícita.
create or replace function public.store_access_allowed(shop uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select public.personalized_trial_access(shop) or exists(
    select 1 from public.stores s
    join public.subscriptions b on b.store_id=s.id and b.kind='plan'
    join public.platform_billing_environment cfg on cfg.singleton=true
    where s.id=shop and s.suspended_at is null
      and b.status='active' and b.provider_id is not null
      and b.provider_environment=cfg.environment
      and b.paid_until >= (now() at time zone 'America/Sao_Paulo')::date
      and exists(select 1 from public.billing_charges c
        where c.entitlement_id=b.id and c.store_id=s.id and c.status='paid'
        and ((c.due_on + interval '1 month')::date - 1)>=(now() at time zone 'America/Sao_Paulo')::date))
$$;
revoke all on function public.store_access_allowed(uuid) from public,anon,authenticated;
grant execute on function public.store_access_allowed(uuid) to service_role;
create or replace function personalized_private.current_limits(shop uuid)
returns table(product_limit integer, photo_limit integer)
language plpgsql volatile security definer set search_path='' as $$
begin
  if public.personalized_trial_access(shop) then
    return query select t.max_products,t.max_photos_per_product from public.personalized_trials tr
      join public.personalized_contract_terms t on t.id=tr.terms_id where tr.store_id=shop;
    if found then return; end if;
  end if;
  return query
    select t.max_products,t.max_photos_per_product
    from public.subscriptions s
    join public.personalized_contract_state st on st.contract_id=s.id and st.store_id=s.store_id
    join public.personalized_contract_terms t on t.id=st.active_terms_id and t.contract_id=s.id and t.store_id=s.store_id
    join public.stores store on store.id=s.store_id and store.suspended_at is null
    join public.platform_billing_environment cfg on cfg.singleton=true and cfg.environment=s.provider_environment
    where s.store_id=shop and s.kind='plan' and s.status in ('active','late')
      and s.provider_id is not null and s.paid_until is not null
      and (s.paid_until >= (now() at time zone 'America/Sao_Paulo')::date
           or (s.status='late' and not s.cancel_at_period_end
             and s.paid_until+5 >= (now() at time zone 'America/Sao_Paulo')::date));
  if not found then raise exception 'Plano personalizado sem cobertura vigente' using errcode='P0001'; end if;
end $$;

revoke all on function personalized_private.current_limits(uuid) from public,anon,authenticated,service_role;

create function public.upgrade_personalized_trial(shop uuid,actor uuid,quote jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare tr public.personalized_trials%rowtype; old_terms public.personalized_contract_terms%rowtype;
  new_terms public.personalized_contract_terms%rowtype; s public.subscriptions%rowtype;
begin
  if shop is null or actor is null or jsonb_typeof(quote) is distinct from 'object'
    or quote->>'kind' is distinct from 'plan' then raise exception 'Upgrade inválido'; end if;
  perform personalized_private.lock_shop(shop);
  select * into tr from public.personalized_trials x where x.store_id=shop and x.actor_id=actor for update;
  if not found or not public.personalized_trial_access(shop) then raise exception 'Cortesia não está vigente'; end if;
  select * into s from public.subscriptions x where x.id=tr.contract_id and x.store_id=shop for update;
  if s.provider_environment<>'sandbox' or s.provider_id is not null or s.creating_since is not null
    or s.customer_ref is not null or s.customer_creating_since is not null
    or exists(select 1 from public.billing_charges x where x.entitlement_id=s.id)
    then raise exception 'Alteração financeira requer conciliação'; end if;
  select * into old_terms from public.personalized_contract_terms x where x.id=tr.terms_id;
  if to_jsonb(old_terms) @> quote then return jsonb_build_object('endsAt',tr.ends_at,'monthlyCents',old_terms.monthly_cents); end if;
  if quote->>'sales_mode' is distinct from old_terms.sales_mode
    or (quote->>'max_products')::int<old_terms.max_products
    or (quote->>'max_photos_per_product')::int<old_terms.max_photos_per_product
    or (quote->>'monthly_cents')::int<old_terms.monthly_cents
    or ((quote->>'max_products')::int=old_terms.max_products and (quote->>'max_photos_per_product')::int=old_terms.max_photos_per_product)
    then raise exception 'Somente upgrade de limites é permitido'; end if;
  insert into public.personalized_contract_terms(contract_id,store_id,kind,revision,price_table_version,effective_from,sales_mode,
    max_products,max_photos_per_product,base_cents,product_cents,photo_cents,rounding_cents,monthly_cents)
  values(s.id,shop,'plan',old_terms.revision+1,quote->>'price_table_version',(now() at time zone 'America/Sao_Paulo')::date,
    old_terms.sales_mode,(quote->>'max_products')::int,(quote->>'max_photos_per_product')::int,(quote->>'base_cents')::int,
    (quote->>'product_cents')::int,(quote->>'photo_cents')::int,(quote->>'rounding_cents')::int,(quote->>'monthly_cents')::int)
    returning * into new_terms;
  if not (to_jsonb(new_terms) @> quote) then raise exception 'Termos inválidos'; end if;
  update public.personalized_contract_state set pending_terms_id=new_terms.id,updated_at=now()
    where contract_id=s.id and store_id=shop and active_terms_id is null and pending_terms_id=old_terms.id;
  if not found then raise exception 'Contrato em conciliação'; end if;
  update public.personalized_trials set terms_id=new_terms.id where store_id=shop;
  update public.subscriptions set monthly_cents=new_terms.monthly_cents where id=s.id;
  return jsonb_build_object('endsAt',tr.ends_at,'monthlyCents',new_terms.monthly_cents);
end $$;
revoke all on function public.upgrade_personalized_trial(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.upgrade_personalized_trial(uuid,uuid,jsonb) to service_role;

-- Congela os termos escolhidos, não recalcula pela tabela pública atual.
-- Se o cliente retornar depois do vencimento, o primeiro ciclo começa no dia do pagamento solicitado.
create function public.prepare_personalized_trial_conversion(shop uuid,actor uuid,expected_cents integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare tr public.personalized_trials%rowtype; s public.subscriptions%rowtype; t public.personalized_contract_terms%rowtype;
  today date:=(now() at time zone 'America/Sao_Paulo')::date;
begin
  perform personalized_private.lock_shop(shop);
  select * into tr from public.personalized_trials x where x.store_id=shop and x.actor_id=actor for update;
  if not found or tr.revoked_at is not null or tr.ends_at>now()
    or not exists(select 1 from public.stores x where x.id=shop and x.owner_id=actor and x.suspended_at is null)
    or not exists(select 1 from public.platform_billing_environment where singleton=true and environment='sandbox')
    then raise exception 'Conversão indisponível'; end if;
  select * into s from public.subscriptions x where x.id=tr.contract_id and x.store_id=shop for update;
  select * into t from public.personalized_contract_terms x where x.id=tr.terms_id and x.contract_id=s.id;
  if not found or expected_cents is distinct from t.monthly_cents or s.monthly_cents<>t.monthly_cents
    or s.provider_environment<>'sandbox' or s.cancel_at_period_end or s.canceled_at is not null
    or not exists(select 1 from public.personalized_contract_state x where x.contract_id=s.id and x.pending_terms_id=t.id)
    then raise exception 'Contrato ou preço divergente'; end if;
  if s.provider_id is null and s.creating_since is null and s.customer_ref is null and s.customer_creating_since is null then
    update public.subscriptions set first_due_on=today,billing_anchor_day=extract(day from today)::smallint,renewal_due_on=today
      where id=s.id;
  end if;
  return s.id;
end $$;
revoke all on function public.prepare_personalized_trial_conversion(uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.prepare_personalized_trial_conversion(uuid,uuid,integer) to service_role;

-- Bloqueia troca direta de modalidade por RPC legado ou escrita na tabela.
create function personalized_private.protect_plan_mode() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.sales_mode is distinct from old.sales_mode and exists(
    select 1 from public.personalized_contract_state x join public.subscriptions s on s.id=x.contract_id
    where x.store_id=old.id and s.kind='plan') then raise exception 'Alteração de modalidade exige upgrade autorizado'; end if;
  return new;
end $$;
revoke all on function personalized_private.protect_plan_mode() from public,anon,authenticated,service_role;
create trigger personalized_protect_mode before update of sales_mode on public.stores
  for each row execute function personalized_private.protect_plan_mode();

-- Configuração global auditável, protegida pelo mesmo controle administrativo da plataforma.
create table public.personalized_trial_campaign_audit (
  id uuid primary key default gen_random_uuid(),actor_id uuid not null references auth.users(id),
  enabled boolean not null,max_grants integer not null,reason text not null,created_at timestamptz not null default now()
);
alter table public.personalized_trial_campaign_audit enable row level security;
revoke all on public.personalized_trial_campaign_audit from public,anon,authenticated,service_role;
create function public.control_personalized_trial_campaign()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_platform_admin() then raise insufficient_privilege; end if;
  return (select jsonb_build_object('enabled',c.enabled,'maxGrants',c.max_grants,'eligibleFrom',c.eligible_from,
    'granted',(select count(*) from public.personalized_trials),
    'active',(select count(*) from public.personalized_trials t where public.personalized_trial_access(t.store_id)))
    from public.personalized_trial_campaign c where singleton=true);
end $$;
revoke all on function public.control_personalized_trial_campaign() from public,anon,authenticated;
grant execute on function public.control_personalized_trial_campaign() to authenticated;
create function public.control_set_personalized_trial_campaign(enable_campaign boolean,grant_limit integer,reason text)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); cfg public.personalized_trial_campaign%rowtype; used bigint;
begin
  if actor is null or not public.is_platform_admin() then raise insufficient_privilege; end if;
  if not exists(select 1 from public.platform_billing_environment where singleton=true and environment='sandbox')
    then raise exception 'Campanha disponível somente em homologação'; end if;
  if enable_campaign is null or grant_limit is null or grant_limit not between 0 and 100000
    or reason is null or length(trim(reason)) not between 3 and 500 then raise exception 'Configuração inválida'; end if;
  select * into cfg from public.personalized_trial_campaign where singleton=true for update;
  select count(*) into used from public.personalized_trials;
  if grant_limit<used or (enable_campaign and grant_limit=0) then raise exception 'Limite inferior às vagas já concedidas'; end if;
  update public.personalized_trial_campaign set enabled=enable_campaign,max_grants=grant_limit,
    eligible_from=case when not cfg.enabled and enable_campaign and used=0 then now() else cfg.eligible_from end
    where singleton=true;
  insert into public.personalized_trial_campaign_audit(actor_id,enabled,max_grants,reason)
    values(actor,enable_campaign,grant_limit,trim(reason));
end $$;
revoke all on function public.control_set_personalized_trial_campaign(boolean,integer,text) from public,anon,authenticated;
grant execute on function public.control_set_personalized_trial_campaign(boolean,integer,text) to authenticated;

commit;
