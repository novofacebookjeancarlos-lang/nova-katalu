-- CANDIDATO. Somente banco descartável, após personalized-plans-schema.proposed.sql.
-- DAD-03/06, SEG-07: ativação explícita por loja, serialização por loja e verificação
-- ao final da transação para permitir substituição de fotos/variações sem falso excesso.
begin;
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
commit;
