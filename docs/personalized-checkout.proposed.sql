-- Candidato de homologação, após schema, invoice e coverage.
-- Só serviço autenticado e Sandbox. Nunca alterar uma assinatura já iniciada.
begin;
create function public.reserve_personalized_initial(
  shop uuid, actor uuid, quote jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare s public.subscriptions%rowtype; b public.subscriptions%rowtype;
  t public.personalized_contract_terms%rowtype; current_state public.personalized_contract_state%rowtype;
  requested_kind text:=quote->>'kind'; requested_price int:=(quote->>'monthly_cents')::int;
  requested_mode text:=quote->>'sales_mode';
  today date:=(now() at time zone 'America/Sao_Paulo')::date;
  chosen uuid; has_contract boolean; has_state boolean;
begin
  if shop is null or actor is null or jsonb_typeof(quote) is distinct from 'object'
    or requested_kind is null or requested_kind not in ('plan','video') or requested_price is null or requested_price<=0
    or not exists(select 1 from public.platform_billing_environment where singleton=true and environment='sandbox')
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
  if requested_kind='video' and (not found or b.provider_environment<>'sandbox' or b.customer_ref is null or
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
      if not found or not (to_jsonb(t) @> quote) or s.provider_environment<>'sandbox'
         or s.cancel_at_period_end or s.status='canceled' then raise exception 'Contrato já reservado ou preço mudou'; end if;
      return s.id;
    end if;
    if s.status<>'pending' or s.paid_until is not null or s.provider_id is not null or s.creating_since is not null
      or s.cancel_at_period_end or s.canceled_at is not null
      or (s.provider_environment<>'sandbox' and (s.customer_ref is not null or s.customer_creating_since is not null))
      or exists(select 1 from public.billing_charges c where c.entitlement_id=s.id)
      then raise exception 'Contrato anterior preservado; solicite alteração assistida'; end if;
    chosen:=s.id;
    update public.subscriptions set monthly_cents=requested_price,provider_environment='sandbox',
      first_due_on=today,billing_anchor_day=extract(day from today)::smallint,renewal_due_on=today
      where id=chosen;
  else
    insert into public.subscriptions(store_id,kind,monthly_cents,provider_environment,customer_ref,first_due_on,billing_anchor_day,renewal_due_on)
      values(shop,requested_kind,requested_price,'sandbox',case when requested_kind='video' then b.customer_ref end,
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
commit;
