-- PROPOSTA: fase 5, após personalized-plans-schema.proposed.sql.
-- Executável somente em banco descartável até aprovação. ARQ-07, DAD-02/03/06, SEG-07.
begin;
create schema personalized_internal;
revoke all on schema personalized_internal from public,anon,authenticated;
create table personalized_internal.limit_pilots (
  store_id uuid primary key references public.stores(id),
  enabled_at timestamptz not null default now()
);
alter table personalized_internal.limit_pilots enable row level security;
revoke all on personalized_internal.limit_pilots from public,anon,authenticated,service_role;

-- Mesmo lock para produtos, variantes, backfill e futura troca de termos.
create function personalized_internal.lock_store(shop uuid)
returns void language sql security invoker set search_path='' as $$
  select pg_advisory_xact_lock(hashtextextended('personalized-usage:'||shop::text,0))
$$;
create function personalized_internal.photo_count(shop uuid, product uuid)
returns integer language sql stable security invoker set search_path='' as $$
  select count(distinct url)::integer from (
    select unnest(p.photos) as url from public.products p where p.store_id=shop and p.id=product
    union all
    select v.photo from public.variants v where v.store_id=shop and v.product_id=product
  ) photos where nullif(btrim(url),'') is not null
$$;

create function personalized_internal.active_limits(shop uuid)
returns table(max_products integer,max_photos integer)
language sql stable security invoker set search_path='' as $$
  select t.max_products,t.max_photos_per_product
  from public.personalized_contract_state s
  join public.personalized_contract_terms t on t.id=s.active_terms_id and t.contract_id=s.contract_id and t.store_id=s.store_id
  join public.subscriptions b on b.id=s.contract_id and b.store_id=s.store_id and b.kind='plan'
  where s.store_id=shop and t.effective_from<=(now() at time zone 'America/Sao_Paulo')::date
$$;

-- A ativação é explícita, exige fatura do snapshot vigente e acesso pago.
-- Não ativa clientes anteriores nem altera preço, vigência, status ou publicação.
create function public.enable_personalized_usage_pilot(shop uuid)
returns void language plpgsql security definer set search_path='' as $$
declare limits record; products_count integer; largest integer;
begin
  perform personalized_internal.lock_store(shop);
  select * into limits from personalized_internal.active_limits(shop);
  if not found or not public.store_access_allowed(shop) or not exists (
    select 1 from public.personalized_contract_state s
    join public.billing_charges c on c.personalized_terms_id=s.active_terms_id and c.entitlement_id=s.contract_id and c.store_id=s.store_id
    where s.store_id=shop and c.status='paid'
      and c.due_on<=(now() at time zone 'America/Sao_Paulo')::date
      and (c.due_on+interval '1 month')::date-1 >= (now() at time zone 'America/Sao_Paulo')::date
  ) then raise exception 'Plano personalizado pago indisponível'; end if;
  select count(*)::integer into products_count from public.products where store_id=shop;
  select coalesce(max(personalized_internal.photo_count(shop,p.id)),0) into largest from public.products p where p.store_id=shop;
  if products_count>limits.max_products or largest>limits.max_photos then
    raise exception 'Uso existente acima da franquia';
  end if;
  insert into public.personalized_usage_counters(store_id,product_count,initialized_at)
    values(shop,products_count,now()) on conflict(store_id) do update
    set product_count=excluded.product_count,initialized_at=now(),updated_at=now();
  insert into public.personalized_product_photo_usage(store_id,product_id,photo_count)
    select shop,p.id,personalized_internal.photo_count(shop,p.id) from public.products p where p.store_id=shop
    on conflict(store_id,product_id) do update set photo_count=excluded.photo_count,updated_at=now();
  insert into personalized_internal.limit_pilots(store_id) values(shop) on conflict do nothing;
end $$;
revoke all on function public.enable_personalized_usage_pilot(uuid) from public,anon,authenticated;
grant execute on function public.enable_personalized_usage_pilot(uuid) to service_role;

-- Retirada da flag não apaga contadores ou histórico; reativação reconcilia.
create function public.disable_personalized_usage_pilot(shop uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform personalized_internal.lock_store(shop);
  delete from personalized_internal.limit_pilots where store_id=shop;
  update public.personalized_usage_counters set initialized_at=null,updated_at=now() where store_id=shop;
end $$;
revoke all on function public.disable_personalized_usage_pilot(uuid) from public,anon,authenticated;
grant execute on function public.disable_personalized_usage_pilot(uuid) to service_role;

-- Serializa inclusive lojas ainda não inscritas, para impedir corrida com o backfill.
-- A chave de tenant e produto não pode ser transferida em piloto.
create function personalized_internal.before_catalog_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare shop uuid;
begin
  if tg_op='DELETE' then shop:=old.store_id; else shop:=new.store_id; end if;
  if tg_op='UPDATE' and old.store_id<>new.store_id then
    -- Transferência de tenant não faz parte da v1; já proibida pelo contrato de isolamento.
    raise exception 'Não é permitido transferir registros entre lojas';
  end if;
  perform personalized_internal.lock_store(shop);
  if tg_op='UPDATE' and tg_table_name='variants' then
    if old.product_id<>new.product_id and exists(select 1 from personalized_internal.limit_pilots where store_id=shop)
      then raise exception 'Não é permitido transferir variações entre produtos em piloto'; end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
create trigger personalized_product_lock before insert or update of store_id,photos or delete
  on public.products for each row execute function personalized_internal.before_catalog_change();
create trigger personalized_variant_lock before insert or update of store_id,product_id,photo or delete
  on public.variants for each row execute function personalized_internal.before_catalog_change();

-- Contador atômico por inclusão/exclusão real (inclusive INSERT ON CONFLICT).
-- O limite de produtos é verificado no mesmo commit da gravação.
create function personalized_internal.count_product_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare shop uuid; cap integer; current_count integer; delta integer;
begin
  if tg_op='DELETE' then shop:=old.store_id; delta:=-1; else shop:=new.store_id; delta:=1; end if;
  if not exists(select 1 from personalized_internal.limit_pilots where store_id=shop) then return null; end if;
  select max_products into cap from personalized_internal.active_limits(shop);
  if cap is null then raise exception 'Franquia personalizada indisponível'; end if;
  update public.personalized_usage_counters set product_count=product_count+delta,updated_at=now()
    where store_id=shop and initialized_at is not null returning product_count into current_count;
  if not found then raise exception 'Uso não conciliado'; end if;
  if delta>0 and current_count>cap then raise exception 'Limite de produtos atingido'; end if;
  return null;
end $$;
create trigger personalized_product_count after insert or delete on public.products
  for each row execute function personalized_internal.count_product_change();

-- A foto principal e a de variante contam uma vez quando a referência é igual.
-- Checagem diferida: o RPC salva produto e variantes em etapas; a franquia
-- compara o estado FINAL da transação (troca de fotos não é soma temporária).
create function personalized_internal.check_product_photos()
returns trigger language plpgsql security definer set search_path='' as $$
declare shop uuid; product uuid; cap integer; actual integer; prior integer;
begin
  if tg_op='DELETE' then shop:=old.store_id; else shop:=new.store_id; end if;
  if tg_table_name='products' then
    if tg_op='DELETE' then return null; end if;
    product:=new.id;
  else
    if tg_op='DELETE' then product:=old.product_id; else product:=new.product_id; end if;
  end if;
  if not exists(select 1 from personalized_internal.limit_pilots where store_id=shop) then return null; end if;
  if not exists(select 1 from public.products where store_id=shop and id=product) then return null; end if;
  select max_photos into cap from personalized_internal.active_limits(shop);
  if cap is null then raise exception 'Franquia personalizada indisponível'; end if;
  actual:=personalized_internal.photo_count(shop,product);
  select photo_count into prior from public.personalized_product_photo_usage where store_id=shop and product_id=product;
  if actual>cap and actual>coalesce(prior,0) then raise exception 'Limite de fotos por produto atingido'; end if;
  insert into public.personalized_product_photo_usage(store_id,product_id,photo_count) values(shop,product,actual)
    on conflict(store_id,product_id) do update set photo_count=excluded.photo_count,updated_at=now();
  return null;
end $$;
create constraint trigger personalized_product_photos after insert or update of photos
  on public.products deferrable initially deferred for each row execute function personalized_internal.check_product_photos();
create constraint trigger personalized_variant_photos after insert or update of photo,product_id or delete
  on public.variants deferrable initially deferred for each row execute function personalized_internal.check_product_photos();

-- Serviço não deve forjar contadores; backfill e triggers são os escritores.
revoke insert,update,delete on public.personalized_usage_counters,public.personalized_product_photo_usage from service_role;
revoke all on all functions in schema personalized_internal from public,anon,authenticated,service_role;
commit;
