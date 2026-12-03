-- Operação unificada na rota de cobrança existente. Campanha inicialmente desligada.
begin;
set local lock_timeout='5s';
create schema if not exists personalized_private;
revoke all on schema personalized_private from public,anon,authenticated;
create table personalized_private.enforced_stores (
  store_id uuid primary key references public.stores(id),
  enabled_at timestamptz not null default now()
);
alter table personalized_private.enforced_stores enable row level security;
revoke all on personalized_private.enforced_stores from public,anon,authenticated,service_role;

create function personalized_private.lock_shop(shop uuid) returns void
language sql set search_path='' as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(shop::text, 52713))
$$;
revoke all on function personalized_private.lock_shop(uuid) from public,anon,authenticated,service_role;

-- A contagem ignora referências vazias e deduplica a mesma URL no produto e nas variações.
create function personalized_private.photo_count(shop uuid, item uuid) returns integer
language sql volatile set search_path='' as $$
  select count(distinct url)::integer from (
    select unnest(p.photos) as url from public.products p where p.store_id=shop and p.id=item
    union all
    select v.photo from public.variants v where v.store_id=shop and v.product_id=item
  ) as refs where nullif(trim(url),'') is not null
$$;
revoke all on function personalized_private.photo_count(uuid,uuid) from public,anon,authenticated,service_role;

-- O lock também é obtido para lojas ainda não habilitadas: evita corrida com o backfill.
create function personalized_private.lock_catalog_write() returns trigger
language plpgsql security definer set search_path='' as $$
declare shop uuid;
begin
  shop:=case when tg_op='DELETE' then old.store_id else new.store_id end;
  if tg_op='UPDATE' and (new.store_id<>old.store_id or new.id<>old.id) then
    raise exception 'Identidade do registro não pode ser alterada' using errcode='23514';
  end if;
  if tg_op='UPDATE' and tg_table_name='variants' then
    if new.product_id<>old.product_id then
      raise exception 'Produto da variação não pode ser alterado' using errcode='23514';
    end if;
  end if;
  perform personalized_private.lock_shop(shop);
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function personalized_private.lock_catalog_write() from public,anon,authenticated,service_role;

-- Uma loja sem adesão explícita mantém integralmente a regra anterior.
-- Uma loja aderente sem snapshot vigente falha fechada, sem apagar registros.
create function personalized_private.current_limits(shop uuid)
returns table(product_limit integer, photo_limit integer)
language plpgsql volatile security definer set search_path='' as $$
begin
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

create function personalized_private.refresh_catalog_usage(shop uuid, item uuid, enforce boolean)
returns void language plpgsql security definer set search_path='' as $$
declare n integer; photos integer; max_p integer; max_f integer; prior integer;
begin
  perform personalized_private.lock_shop(shop);
  if not exists(select 1 from personalized_private.enforced_stores e where e.store_id=shop) then return; end if;
  if enforce then select product_limit,photo_limit into max_p,max_f from personalized_private.current_limits(shop); end if;
  select product_count into n from public.personalized_usage_counters where store_id=shop and initialized_at is not null;
  if not found then raise exception 'Consumo não conciliado' using errcode='P0001'; end if;
  if exists(select 1 from public.products p where p.store_id=shop and p.id=item) then
    photos:=personalized_private.photo_count(shop,item);
    select photo_count into prior from public.personalized_product_photo_usage where store_id=shop and product_id=item;
    if enforce and photos>max_f and (prior is null or photos>prior) then
      raise exception 'Limite de fotos por produto: % de %. Remova % ou faça upgrade.',photos,max_f,photos-max_f using errcode='P0001';
    end if;
    insert into public.personalized_product_photo_usage(store_id,product_id,photo_count)
    values(shop,item,photos) on conflict(store_id,product_id) do update
      set photo_count=excluded.photo_count,updated_at=now();
  end if;
  update public.personalized_usage_counters set updated_at=now() where store_id=shop;
end $$;
revoke all on function personalized_private.refresh_catalog_usage(uuid,uuid,boolean) from public,anon,authenticated,service_role;

create function personalized_private.check_catalog_write() returns trigger
language plpgsql security definer set search_path='' as $$
declare shop uuid; item uuid;
begin
  shop:=case when tg_op='DELETE' then old.store_id else new.store_id end;
  if tg_table_name='products' then item:=case when tg_op='DELETE' then old.id else new.id end;
  else item:=case when tg_op='DELETE' then old.product_id else new.product_id end; end if;
  -- Exclusão é permitida para reduzir consumo; INSERT/UPDATE exigem cobertura e teto.
  perform personalized_private.refresh_catalog_usage(shop,item,tg_op<>'DELETE');
  return null;
end $$;
revoke all on function personalized_private.check_catalog_write() from public,anon,authenticated,service_role;

-- Contador incremental, protegido pelo lock anterior. Rollback de limite reverte o delta.
create function personalized_private.adjust_product_count() returns trigger
language plpgsql security definer set search_path='' as $$
declare shop uuid:=case when tg_op='DELETE' then old.store_id else new.store_id end; n integer; cap integer;
begin
  if exists(select 1 from personalized_private.enforced_stores e where e.store_id=shop) then
    update public.personalized_usage_counters set product_count=product_count+case when tg_op='DELETE' then -1 else 1 end,
      updated_at=now() where store_id=shop and initialized_at is not null returning product_count into n;
    if not found then raise exception 'Consumo não conciliado'; end if;
    if tg_op='INSERT' then
      select product_limit into cap from personalized_private.current_limits(shop);
      if n>cap then raise exception 'Limite de produtos: % de %. Remova % ou faça upgrade.',n,cap,n-cap using errcode='P0001'; end if;
    end if;
  end if;
  return null;
end $$;
revoke all on function personalized_private.adjust_product_count() from public,anon,authenticated,service_role;
create trigger personalized_product_delta after insert or delete on public.products
  for each row execute function personalized_private.adjust_product_count();

create trigger personalized_product_lock before insert or update or delete on public.products
  for each row execute function personalized_private.lock_catalog_write();
create trigger personalized_variant_lock before insert or update or delete on public.variants
  for each row execute function personalized_private.lock_catalog_write();
create constraint trigger personalized_product_limits after insert or update or delete on public.products
  deferrable initially deferred for each row execute function personalized_private.check_catalog_write();
create constraint trigger personalized_variant_limits after insert or update or delete on public.variants
  deferrable initially deferred for each row execute function personalized_private.check_catalog_write();

-- Somente proprietário do schema (operação de homologação). Não expor via RPC.
-- Não chama automaticamente, não concede vitalício, não muda assinatura.
create function personalized_private.initialize_catalog_usage(shop uuid, allow_existing_excess boolean default false) returns void
language plpgsql security definer set search_path='' as $$
declare max_p integer; max_f integer; n integer; peak integer;
begin
  perform personalized_private.lock_shop(shop);
  select product_limit,photo_limit into max_p,max_f from personalized_private.current_limits(shop);
  select count(*)::integer into n from public.products p where p.store_id=shop;
  select coalesce(max(personalized_private.photo_count(shop,p.id)),0) into peak from public.products p where p.store_id=shop;
  if not allow_existing_excess and (n>max_p or peak>max_f) then raise exception 'Consumo atual excede os limites do contrato'; end if;
  insert into public.personalized_usage_counters(store_id,product_count,initialized_at)
  values(shop,n,now()) on conflict(store_id) do update set product_count=excluded.product_count,initialized_at=now(),updated_at=now();
  insert into public.personalized_product_photo_usage(store_id,product_id,photo_count)
    select shop,p.id,personalized_private.photo_count(shop,p.id) from public.products p where p.store_id=shop
  on conflict(store_id,product_id) do update set photo_count=excluded.photo_count,updated_at=now();
  insert into personalized_private.enforced_stores(store_id) values(shop) on conflict do nothing;
end $$;
revoke all on function personalized_private.initialize_catalog_usage(uuid,boolean) from public,anon,authenticated,service_role;

create function public.reserve_personalized_initial(
  shop uuid, actor uuid, quote jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare s public.subscriptions%rowtype; b public.subscriptions%rowtype;
  t public.personalized_contract_terms%rowtype; current_state public.personalized_contract_state%rowtype;
  env text:=(select environment from public.platform_billing_environment where singleton=true);
  requested_kind text:=quote->>'kind'; requested_price int:=(quote->>'monthly_cents')::int;
  requested_mode text:=quote->>'sales_mode';
  today date:=(now() at time zone 'America/Sao_Paulo')::date;
  chosen uuid; has_contract boolean; has_state boolean;
begin
  if shop is null or actor is null or jsonb_typeof(quote) is distinct from 'object'
    or requested_kind is null or requested_kind<>'plan' or requested_price is null or requested_price<=0
    or env is null
    then raise exception 'Contratação personalizada indisponível'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(shop::text,52713));
  if requested_kind='video' and to_regclass('public.subscriptions_legacy_store_unique') is not null then
    raise exception 'Vídeos indisponíveis até o cutover comercial'; end if;
  if not exists(select 1 from public.stores x where x.id=shop and x.owner_id=actor
    and x.onboarding_step>=6 and x.suspended_at is null
    and (requested_kind='video' or x.sales_mode=requested_mode)) then raise exception 'Loja ou modalidade indisponível'; end if;
  if exists(select 1 from public.legacy_lifetime_grants x where x.store_id=shop and x.revoked_at is null)
    and requested_kind='plan' then raise exception 'Plano vitalício não pode ser cobrado'; end if;
  select * into b from public.subscriptions x where x.store_id=shop and x.kind='plan' for update;
  if requested_kind='video' and (not found or b.provider_environment<>env or b.customer_ref is null or
    not (public.store_access_allowed(shop) or (b.status='pending' and exists(
      select 1 from public.personalized_contract_state z where z.contract_id=b.id and z.pending_terms_id is not null))))
    then raise exception 'Plano base não elegível para vídeo'; end if;
  select * into s from public.subscriptions x where x.store_id=shop and x.kind=requested_kind
    and (requested_kind='plan' or x.status<>'canceled') for update;
  has_contract:=found;
  if has_contract then
    select * into current_state from public.personalized_contract_state x where x.contract_id=s.id and x.store_id=shop;
    has_state:=found;
    if has_state then
      select * into t from public.personalized_contract_terms x where x.id=coalesce(current_state.pending_terms_id,current_state.active_terms_id);
      if not found or not (to_jsonb(t) @> quote) or s.provider_environment<>env
         or s.cancel_at_period_end or s.status='canceled' then raise exception 'Contrato já reservado ou preço mudou'; end if;
      return s.id;
    end if;
    if s.status<>'pending' or s.paid_until is not null or s.provider_id is not null or s.creating_since is not null
      or s.cancel_at_period_end or s.canceled_at is not null
      or (s.provider_environment<>env and (s.customer_ref is not null or s.customer_creating_since is not null))
      or exists(select 1 from public.billing_charges c where c.entitlement_id=s.id)
      then raise exception 'Contrato anterior preservado; solicite alteração assistida'; end if;
    chosen:=s.id;
    update public.subscriptions set monthly_cents=requested_price,provider_environment=env,
      first_due_on=today,billing_anchor_day=extract(day from today)::smallint,renewal_due_on=today
      where id=chosen;
  else
    insert into public.subscriptions(store_id,kind,monthly_cents,provider_environment,customer_ref,first_due_on,billing_anchor_day,renewal_due_on)
      values(shop,requested_kind,requested_price,env,case when requested_kind='video' then b.customer_ref end,
        today,extract(day from today)::smallint,today) returning id into chosen;
  end if;
  if requested_kind='plan' then
    if (select count(*) from public.products x where x.store_id=shop)>(quote->>'max_products')::int
      then raise exception 'Uso de produtos acima da seleção'; end if;
    if exists(select 1 from public.products x where x.store_id=shop and
      (select count(distinct url) from (
        select unnest(x.photos) as url union all
        select v.photo from public.variants v where v.store_id=shop and v.product_id=x.id
      ) refs where nullif(trim(url),'') is not null)>(quote->>'max_photos_per_product')::int)
      then raise exception 'Uso de fotos acima da seleção'; end if;
  end if;
  insert into public.personalized_contract_terms(contract_id,store_id,kind,revision,price_table_version,effective_from,sales_mode,
    max_products,max_photos_per_product,max_videos,max_views_per_cycle,base_cents,product_cents,photo_cents,rounding_cents,
    video_hosting_cents,video_views_cents,monthly_cents)
  values(chosen,shop,requested_kind,1,quote->>'price_table_version',today,requested_mode,
    (quote->>'max_products')::int,(quote->>'max_photos_per_product')::int,(quote->>'max_videos')::int,(quote->>'max_views_per_cycle')::int,
    coalesce((quote->>'base_cents')::int,0),coalesce((quote->>'product_cents')::int,0),coalesce((quote->>'photo_cents')::int,0),
    coalesce((quote->>'rounding_cents')::int,0),coalesce((quote->>'video_hosting_cents')::int,0),coalesce((quote->>'video_views_cents')::int,0),
    requested_price) returning * into t;
  -- Impede que uma chave não reconhecida seja ignorada silenciosamente.
  if not (to_jsonb(t) @> quote) then raise exception 'Termos inválidos'; end if;
  insert into public.personalized_contract_state(contract_id,store_id,pending_terms_id) values(chosen,shop,t.id);
  return chosen;
end $$;
revoke all on function public.reserve_personalized_initial(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.reserve_personalized_initial(uuid,uuid,jsonb) to service_role;

-- Evita que o checkout fixo concorrente substitua o preço de uma reserva personalizada.
create function personalized_private.protect_personalized_price() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.personalized_contract_state st where st.contract_id=old.id)
    and (new.provider_environment<>old.provider_environment or not exists(
      select 1 from public.personalized_contract_state st join public.personalized_contract_terms t
        on t.id in (st.active_terms_id,st.pending_terms_id) and t.contract_id=st.contract_id
      where st.contract_id=old.id and t.monthly_cents=new.monthly_cents))
    then raise exception 'Preço ou ambiente de contrato personalizado protegido'; end if;
  return new;
end $$;
revoke all on function personalized_private.protect_personalized_price() from public,anon,authenticated,service_role;
create trigger protect_personalized_price before update of monthly_cents,provider_environment on public.subscriptions
  for each row execute function personalized_private.protect_personalized_price();

create function public.start_personalized_trial(shop uuid,actor uuid,quote jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg public.personalized_trial_campaign%rowtype; trial public.personalized_trials%rowtype;
  s public.subscriptions%rowtype; t public.personalized_contract_terms%rowtype;
  chosen uuid; start_time timestamptz:=now(); end_time timestamptz:=now()+interval '720 hours'; due date;
begin
  if shop is null or actor is null or jsonb_typeof(quote) is distinct from 'object' or quote->>'kind' is distinct from 'plan'
    or not exists(select 1 from public.platform_billing_environment where singleton=true and environment in ('sandbox','production'))
    then raise exception 'Cortesia indisponível'; end if;
  -- Lock da campanha coordena novas adesões com o encerramento administrativo.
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
  if not cfg.enabled
    or not exists(select 1 from auth.users u where u.id=actor and u.created_at>=cfg.eligible_from)
    or exists(select 1 from public.personalized_trials x where x.actor_id=actor)
    then raise exception 'Campanha de cortesia indisponível'; end if;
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
  if s.provider_environment is distinct from (select environment from public.platform_billing_environment where singleton=true) or s.provider_id is not null or s.creating_since is not null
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
  if not found then
    select * into s from public.subscriptions x where x.store_id=shop and x.kind='plan' for update;
    if not found or s.provider_id is not null or s.monthly_cents is distinct from expected_cents or s.status<>'pending'
       or not exists(select 1 from public.stores x where x.id=shop and x.owner_id=actor and x.suspended_at is null)
       or not exists(select 1 from public.personalized_contract_state st where st.contract_id=s.id and st.pending_terms_id is not null and st.active_terms_id is null)
       then raise exception 'Conversão indisponível'; end if;
    if s.customer_ref is null and s.customer_creating_since is null and s.creating_since is null then
      update public.subscriptions set first_due_on=today,billing_anchor_day=extract(day from today)::smallint,renewal_due_on=today where id=s.id;
    end if;
    return s.id;
  end if;
  if tr.revoked_at is not null or tr.ends_at>now()
    or not exists(select 1 from public.stores x where x.id=shop and x.owner_id=actor and x.suspended_at is null)
    or not exists(select 1 from public.platform_billing_environment where singleton=true and environment in ('sandbox','production'))
    then raise exception 'Conversão indisponível'; end if;
  select * into s from public.subscriptions x where x.id=tr.contract_id and x.store_id=shop for update;
  select * into t from public.personalized_contract_terms x where x.id=tr.terms_id and x.contract_id=s.id;
  if not found or expected_cents is distinct from t.monthly_cents or s.monthly_cents<>t.monthly_cents
    or s.provider_environment is distinct from (select environment from public.platform_billing_environment where singleton=true) or s.cancel_at_period_end or s.canceled_at is not null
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


create function public.control_personalized_trial_campaign()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_platform_admin() then raise insufficient_privilege; end if;
  return (select jsonb_build_object('enabled',c.enabled,'eligibleFrom',c.eligible_from,
    'granted',(select count(*) from public.personalized_trials),
    'active',(select count(*) from public.personalized_trials t where public.personalized_trial_access(t.store_id)))
    from public.personalized_trial_campaign c where singleton=true);
end $$;
revoke all on function public.control_personalized_trial_campaign() from public,anon,authenticated;
grant execute on function public.control_personalized_trial_campaign() to authenticated;
create function public.control_set_personalized_trial_campaign(enable_campaign boolean,reason text)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); cfg public.personalized_trial_campaign%rowtype;
begin
  if actor is null or not public.is_platform_admin() then raise insufficient_privilege; end if;
  if not exists(select 1 from public.platform_billing_environment where singleton=true and environment in ('sandbox','production'))
    then raise exception 'Campanha disponível somente em homologação'; end if;
  if enable_campaign is null
    or reason is null or length(trim(reason)) not between 3 and 500 then raise exception 'Configuração inválida'; end if;
  select * into cfg from public.personalized_trial_campaign where singleton=true for update;
  update public.personalized_trial_campaign set enabled=enable_campaign,
    eligible_from=case when not cfg.enabled and enable_campaign and not exists(select 1 from public.personalized_trials) then now() else cfg.eligible_from end
    where singleton=true;
  insert into public.personalized_trial_campaign_audit(actor_id,enabled,reason)
    values(actor,enable_campaign,trim(reason));
end $$;
revoke all on function public.control_set_personalized_trial_campaign(boolean,text) from public,anon,authenticated;
grant execute on function public.control_set_personalized_trial_campaign(boolean,text) to authenticated;


-- O webhook existente continua processando o PIX; o snapshot é associado na mesma transação.
create function personalized_private.bind_plan_invoice() returns trigger
language plpgsql security definer set search_path='' as $$
declare t public.personalized_contract_terms%rowtype;
begin
  select terms.* into t from public.personalized_contract_state st
    join public.personalized_contract_terms terms on terms.id=coalesce(st.active_terms_id,st.pending_terms_id)
    where st.contract_id=new.entitlement_id and st.store_id=new.store_id and terms.kind='plan';
  if not found then return new; end if;
  if new.amount_cents<>t.monthly_cents or new.due_on<t.effective_from then
    raise exception 'Fatura divergente do plano contratado';
  end if;
  new.personalized_terms_id:=t.id;
  return new;
end $$;
revoke all on function personalized_private.bind_plan_invoice() from public,anon,authenticated,service_role;
create trigger personalized_bind_plan_invoice before insert or update on public.billing_charges
for each row execute function personalized_private.bind_plan_invoice();
create function personalized_private.activate_paid_plan() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.personalized_terms_id is not null and new.status='paid' then
    update public.personalized_contract_state set active_terms_id=new.personalized_terms_id,pending_terms_id=null,updated_at=now()
      where contract_id=new.entitlement_id and store_id=new.store_id and active_terms_id is null
        and pending_terms_id=new.personalized_terms_id;
  end if;
  return null;
end $$;
revoke all on function personalized_private.activate_paid_plan() from public,anon,authenticated,service_role;
create trigger personalized_activate_paid_plan after insert or update on public.billing_charges
for each row execute function personalized_private.activate_paid_plan();
-- Não alterar a modalidade de contrato personalizado nem sobrescrever preço pelo checkout fixo.

create function personalized_private.initialize_paid_limits() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.kind='plan' and new.status='active' and exists(select 1 from public.personalized_contract_state st where st.contract_id=new.id and st.active_terms_id is not null)
   and not exists(select 1 from personalized_private.enforced_stores e where e.store_id=new.store_id) then
   perform personalized_private.initialize_catalog_usage(new.store_id,true);
 end if;
 return null;
end $$;
revoke all on function personalized_private.initialize_paid_limits() from public,anon,authenticated,service_role;
create trigger personalized_initialize_paid_limits after update of status on public.subscriptions for each row execute function personalized_private.initialize_paid_limits();
create function public.katalu_personalized_release_marker() returns text language sql stable set search_path='' as $$ select 'personalized-unified-v1'::text $$;
revoke all on function public.katalu_personalized_release_marker() from public;
grant execute on function public.katalu_personalized_release_marker() to anon,authenticated,service_role;
commit;
