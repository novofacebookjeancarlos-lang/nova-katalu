-- Candidato de homologação; depende de personalized-invoice.proposed.sql.
-- Mantém o mesmo ponto de entrada do webhook e da conciliação do #70.
begin;
create schema if not exists personalized_private;
revoke all on schema personalized_private from public,anon,authenticated;

create function personalized_private.refresh_personalized_coverage(shop uuid, contract uuid)
returns void language plpgsql security definer set search_path='' as $$
declare s public.subscriptions%rowtype; st public.personalized_contract_state%rowtype;
  t public.personalized_contract_terms%rowtype;
  today date:=(now() at time zone 'America/Sao_Paulo')::date;
  latest_due date; latest_terms uuid; next_month date; renewal date; actual_due date;
  coverage date; grace date; next_status text; anchor integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(shop::text,52713));
  select * into s from public.subscriptions x where x.id=contract and x.store_id=shop
    and x.kind in ('plan','video') and x.provider_environment='sandbox' for update;
  if not found then raise exception 'Contrato personalizado inválido'; end if;
  select * into st from public.personalized_contract_state x where x.contract_id=contract and x.store_id=shop for update;
  if not found then raise exception 'Termos indisponíveis'; end if;
  -- Pagamento antecipado é registrado, mas não ativa antes de começar o ciclo.
  select c.due_on,c.personalized_terms_id into latest_due,latest_terms
    from public.billing_charges c where c.entitlement_id=contract and c.store_id=shop
      and c.personalized_terms_id is not null and c.status='paid' and c.due_on<=today
    order by c.due_on desc,c.observed_at desc limit 1;
  if latest_due is not null then
    anchor:=coalesce(s.billing_anchor_day::int,extract(day from latest_due)::int);
    next_month:=(date_trunc('month',latest_due::timestamp)+interval '1 month')::date;
    renewal:=next_month+least(anchor,extract(day from (next_month+interval '1 month - 1 day'))::int)-1;
    select min(c.due_on) into actual_due from public.billing_charges c
      where c.entitlement_id=contract and c.store_id=shop and c.personalized_terms_id is not null
        and c.status<>'canceled' and c.due_on>=next_month and c.due_on<(next_month+interval '1 month')::date;
    renewal:=coalesce(actual_due,renewal);
    coverage:=renewal-1;
    if not s.cancel_at_period_end then grace:=coverage+5; end if;
  end if;
  -- Nunca reverter automaticamente a revisão depois de estorno; reavaliar acesso.
  -- Revisões de mudança exigem checagem de consumo e transição própria, ainda desabilitadas.
  if st.active_terms_id is not null and latest_terms is distinct from st.active_terms_id then
    coverage:=null; grace:=null;
  end if;
  if st.active_terms_id is null and latest_terms=st.pending_terms_id and coverage>=today
      and s.canceled_at is null then
    select * into t from public.personalized_contract_terms x where x.id=latest_terms;
    if s.kind='plan' and not exists(select 1 from public.stores x where x.id=shop and x.sales_mode=t.sales_mode) then
      raise exception 'Modalidade da loja divergente';
    end if;
    update public.personalized_contract_state set active_terms_id=latest_terms,pending_terms_id=null,updated_at=now()
      where contract_id=contract and store_id=shop;
    update public.subscriptions set monthly_cents=t.monthly_cents where id=contract;
  end if;
  next_status:=case when s.canceled_at is not null then 'canceled'
    when s.cancel_at_period_end and (coverage is null or today>coverage) then
      case when s.cancellation_confirmed_at is not null then 'canceled' else 'suspended' end
    when coverage>=today then 'active'
    when grace>=today then 'late'
    when st.active_terms_id is not null then 'suspended'
    when exists(select 1 from public.billing_charges c where c.entitlement_id=contract and c.status='late') then 'late'
    else 'pending' end;
  update public.subscriptions set paid_until=coverage,renewal_due_on=renewal,grace_until=grace,
    status=next_status,canceled_at=case when next_status='canceled' then coalesce(canceled_at,now()) else canceled_at end
    where id=contract and store_id=shop;
  -- Activation initializes material counters only after the enforcement proposal is installed.
  if s.kind='plan' and next_status='active' and st.active_terms_id is null
    and pg_catalog.to_regprocedure('personalized_private.initialize_catalog_usage(uuid,boolean)') is not null then
    execute 'select personalized_private.initialize_catalog_usage($1,true)' using shop;
  end if;
  if s.kind='video' and next_status='active'
    and pg_catalog.to_regprocedure('personalized_private.ensure_video_cycle(uuid,uuid)') is not null then
    execute 'select personalized_private.ensure_video_cycle($1,$2)' using shop,contract;
  end if;
end $$;
revoke all on function personalized_private.refresh_personalized_coverage(uuid,uuid) from public,anon,authenticated,service_role;

-- Preserva o comportamento de contratos existentes sem snapshot.
alter function public.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz)
  rename to apply_billing_snapshot_previous;
revoke all on function public.apply_billing_snapshot_previous(text,text,text,integer,date,text,timestamptz)
  from public,anon,authenticated,service_role;

create function public.apply_billing_snapshot(
  event_key text, subscription_key text, payment_key text, amount integer,
  due date, outcome text, observation timestamptz
) returns boolean language plpgsql security definer set search_path='' as $$
declare s public.subscriptions%rowtype; st public.personalized_contract_state%rowtype;
  terms uuid; found_state boolean;
begin
  select * into s from public.subscriptions x where x.provider_id=subscription_key;
  if not found then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(s.store_id::text,52713));
  select * into s from public.subscriptions x where x.id=s.id and x.provider_id=subscription_key for update;
  if not found then return false; end if;
  select * into st from public.personalized_contract_state x where x.contract_id=s.id and x.store_id=s.store_id;
  found_state:=found;
  if not found_state then
    if s.kind='video' then return false; end if;
    return public.apply_billing_snapshot_previous(event_key,subscription_key,payment_key,amount,due,outcome,observation);
  end if;
  if s.provider_environment<>'sandbox' or not exists(select 1 from public.platform_billing_environment
      where singleton=true and environment='sandbox') then return false; end if;
  select c.personalized_terms_id into terms from public.billing_charges c
    where c.provider_payment_id=payment_key;
  if not found then
    select t.id into terms from public.personalized_contract_terms t
      where t.contract_id=s.id and t.store_id=s.store_id and t.effective_from<=due
        and t.id in (st.active_terms_id,st.pending_terms_id)
      order by t.effective_from desc,t.revision desc limit 1;
  end if;
  if terms is null or not public.record_personalized_invoice(s.store_id,s.id,terms,subscription_key,
      payment_key,event_key,amount,due,outcome,observation) then return false; end if;
  perform personalized_private.refresh_personalized_coverage(s.store_id,s.id);
  return true;
end $$;
revoke all on function public.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz)
  from public,anon,authenticated;
grant execute on function public.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz) to service_role;
revoke all on function public.record_personalized_invoice(uuid,uuid,uuid,text,text,text,integer,date,text,timestamptz)
  from public,anon,authenticated,service_role;

-- Reprocessamento por job do servidor para vencimento e pagamentos antecipados.
create function public.refresh_personalized_contract(shop uuid, contract uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.platform_billing_environment where singleton=true and environment='sandbox')
    then raise exception 'Ambiente financeiro divergente'; end if;
  perform personalized_private.refresh_personalized_coverage(shop,contract);
end $$;
revoke all on function public.refresh_personalized_contract(uuid,uuid) from public,anon,authenticated;
grant execute on function public.refresh_personalized_contract(uuid,uuid) to service_role;
commit;
