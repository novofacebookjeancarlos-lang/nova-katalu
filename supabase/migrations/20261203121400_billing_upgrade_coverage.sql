-- DAD-04, PAG-01: apuração separada de cobertura e tolerância dos upgrades.
-- Um pagamento inicial pendente nunca habilita o recurso.
create function public.refresh_upgrade_coverage(contract uuid)
returns void language plpgsql security invoker set search_path=''
as $function$
declare contract_row public.subscriptions%rowtype; latest_paid date; next_month date;
  expected_due date; actual_due date; renewal date; coverage date; grace date;
  today date:=(now() at time zone 'America/Sao_Paulo')::date; new_status text;
begin
  select * into contract_row from public.subscriptions where id=contract and kind<>'plan' for update;
  if not found then raise exception 'Contrato de upgrade inválido'; end if;
  select max(c.due_on) into latest_paid from public.billing_charges c
    where c.entitlement_id=contract and c.store_id=contract_row.store_id and c.status='paid';
  if latest_paid is not null then
    next_month:=(date_trunc('month',latest_paid::timestamp)+interval '1 month')::date;
    expected_due:=next_month+least(contract_row.billing_anchor_day::int,
      extract(day from (next_month+interval '1 month - 1 day'))::int)-1;
    -- Quando já há cobrança oficial no mês de renovação, sua data prevalece.
    -- Não usar uma cobrança de mês posterior para prolongar cobertura gratuitamente.
    select min(c.due_on) into actual_due from public.billing_charges c
      where c.entitlement_id=contract and c.store_id=contract_row.store_id and c.status<>'canceled'
        and c.due_on>=next_month and c.due_on<(next_month+interval '1 month')::date;
    renewal:=coalesce(actual_due,expected_due);
    coverage:=renewal-1;
    if not contract_row.cancel_at_period_end then grace:=renewal+3; end if;
  else
    renewal:=contract_row.first_due_on;
  end if;
  new_status:=case
    when contract_row.canceled_at is not null then 'canceled'
    when contract_row.cancel_at_period_end and (coverage is null or today>coverage) then
      case when contract_row.cancellation_confirmed_at is not null then 'canceled' else 'suspended' end
    when coverage>=today then 'active'
    when grace>=today then case when today<=renewal then 'active' else 'late' end
    when coverage is not null then 'suspended'
    when exists(select 1 from public.billing_charges c
      where c.entitlement_id=contract and c.status='late') then 'late'
    else 'pending' end;
  update public.subscriptions set paid_until=coverage,renewal_due_on=renewal,
    grace_until=grace,status=new_status,
    canceled_at=case when new_status='canceled' then coalesce(canceled_at,now()) else canceled_at end
    where id=contract;
end $function$;
revoke all on function public.refresh_upgrade_coverage(uuid) from public,anon,authenticated;

create or replace function public.apply_billing_snapshot(
 event_key text, subscription_key text, payment_key text, amount integer,
 due date, outcome text, observation timestamptz
) returns boolean language plpgsql security definer set search_path=''
as $function$
declare shop uuid; entitlement uuid; coverage date; expected integer;
  contract_kind text; first_due date;
begin
 select s.store_id,s.id,s.monthly_cents,s.kind,s.first_due_on
 into shop,entitlement,expected,contract_kind,first_due
 from public.subscriptions s where s.provider_id=subscription_key for update;
 if entitlement is null or amount is distinct from expected
    or payment_key is null or event_key is null or due is null
    or observation is null or outcome is null
    or outcome not in ('pending','paid','late','reversed','canceled')
    or (contract_kind<>'plan' and due<first_due) then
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


 if contract_kind<>'plan' then
   perform public.refresh_upgrade_coverage(entitlement);
   return true;
 end if;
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

-- Atualização com lote limitado pelo índice de expiração; execução repetível.
-- A própria autorização consulta datas, portanto não depende do horário do job.
create function public.expire_due_upgrades(environment text, batch_size integer default 200)
returns integer language plpgsql security definer set search_path=''
as $function$
declare current_day date:=(now() at time zone 'America/Sao_Paulo')::date;
  changed integer; cfg text;
begin
  select e.environment into cfg from public.platform_billing_environment e where singleton=true;
  if cfg is distinct from environment or batch_size is null or batch_size not between 1 and 1000
    then raise exception 'Ambiente ou lote inválido'; end if;
  with due as (
    select id from public.subscriptions
    where provider_environment=environment and kind<>'plan' and status in ('active','late')
      and paid_until<current_day
      and (
        (cancel_at_period_end or grace_until<current_day)
        or (status='active' and renewal_due_on<current_day)
      )
    order by paid_until,id limit batch_size for update skip locked
  )
  update public.subscriptions s set
    status=case when s.cancel_at_period_end then
                  case when s.cancellation_confirmed_at is not null then 'canceled' else 'suspended' end
                when s.grace_until<current_day then 'suspended' else 'late' end,
    canceled_at=case when s.cancel_at_period_end and s.cancellation_confirmed_at is not null then coalesce(s.canceled_at,now()) else s.canceled_at end
  from due where s.id=due.id;
  get diagnostics changed=row_count;
  return changed;
end $function$;
revoke all on function public.expire_due_upgrades(text,integer) from public,anon,authenticated;
grant execute on function public.expire_due_upgrades(text,integer) to service_role;
