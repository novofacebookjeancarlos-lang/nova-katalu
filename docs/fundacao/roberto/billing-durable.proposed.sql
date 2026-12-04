-- PROPOSTA ROBERTO. NÃO APLICAR NO BANCO OFICIAL SEM INVENTÁRIO/EVA E APROVAÇÃO.
-- Instalar somente em banco descartável inicialmente. A fila não é autoridade financeira.
begin;
set local lock_timeout='5s';
create schema billing_private;
revoke all on schema billing_private from public,anon,authenticated;
grant usage on schema billing_private to service_role;

create table billing_private.jobs (
  id bigint generated always as identity primary key,
  environment text not null check(environment in ('sandbox','production')),
  kind text not null check(kind in ('payment','domain','google_feed')),
  job_key text not null check(length(job_key) between 1 and 150),
  event_type text,
  payment_id text,
  store_id uuid,
  state text not null default 'queued' check(state in ('queued','processing','done','quarantined')),
  attempts integer not null default 0 check(attempts between 0 and 12),
  received_at timestamptz not null default clock_timestamp(),
  next_attempt_at timestamptz not null default clock_timestamp(),
  lease_id uuid,
  lease_until timestamptz,
  finished_at timestamptz,
  last_error_code text check(last_error_code in ('PAYMENT_RECONCILE','EFFECT_RETRY','IDENTITY_MISMATCH','INVALID_AMOUNT','INVALID_DUE_DATE','STATUS_REVIEW','LEASE_EXHAUSTED')),
  unique(environment,kind,job_key),
  check((kind='payment' and event_type is not null and event_type ~ '^PAYMENT_[A-Z_0-9]+$'
      and payment_id is not null and payment_id ~ '^pay_[a-zA-Z0-9_]{1,145}$' and store_id is null)
    or (kind in ('domain','google_feed') and event_type is null and payment_id is null and store_id is not null)),
  check((state='processing' and lease_id is not null and lease_until is not null)
     or (state<>'processing' and lease_id is null and lease_until is null)),
  check((state in ('done','quarantined'))=(finished_at is not null))
);
alter table billing_private.jobs enable row level security;
revoke all on billing_private.jobs from public,anon,authenticated;
grant select,insert,update on billing_private.jobs to service_role;
grant usage,select on all sequences in schema billing_private to service_role;
create index billing_jobs_ready on billing_private.jobs(environment,kind,next_attempt_at,id)
  where state='queued';
create index billing_jobs_leases on billing_private.jobs(environment,kind,lease_until,id)
  where state='processing';

create function public.billing_enqueue_asaas(p_environment text,p_event_key text,p_event_type text,p_payment_id text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  if not exists(select 1 from public.platform_billing_environment where singleton and environment=p_environment)
    or p_event_key is null or p_event_key !~ '^[!-~]{1,150}$'
    or p_event_key ~ '^(reconcile|trial|cancel-snapshot):'
    or p_event_type is null or length(p_event_type)>100 or p_event_type !~ '^PAYMENT_[A-Z_0-9]+$'
    or p_payment_id is null or p_payment_id !~ '^pay_[a-zA-Z0-9_]{1,145}$'
  then raise exception 'BILLING_INBOX_INVALID'; end if;
  insert into billing_private.jobs(environment,kind,job_key,event_type,payment_id)
    values(p_environment,'payment',p_event_key,p_event_type,p_payment_id)
    on conflict(environment,kind,job_key) do nothing;
  -- Same event id with changed identity is not a legitimate replay.
  if not exists(select 1 from billing_private.jobs where environment=p_environment and kind='payment'
    and job_key=p_event_key and event_type=p_event_type and payment_id=p_payment_id)
  then raise exception 'BILLING_EVENT_COLLISION'; end if;
  return true;
end $$;
revoke all on function public.billing_enqueue_asaas(text,text,text,text) from public,anon,authenticated;
grant execute on function public.billing_enqueue_asaas(text,text,text,text) to service_role;

create function public.billing_claim_job(p_environment text,p_kind text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j billing_private.jobs%rowtype; now_at timestamptz:=clock_timestamp();
begin
  if p_kind is null or p_kind not in ('payment','domain','google_feed')
    or not exists(select 1 from public.platform_billing_environment where singleton and environment=p_environment)
    then raise exception 'BILLING_QUEUE_INVALID'; end if;
  -- Serialize the short claim transaction per environment/kind; never hold a DB lock during HTTP.
  -- At initial volume this intentionally permits only one live lease per queue kind.
  if not pg_try_advisory_xact_lock(hashtextextended('kataluu:billing:'||p_environment||':'||p_kind,0)) then return null; end if;
  update billing_private.jobs set state='quarantined',finished_at=now_at,lease_id=null,lease_until=null,
    last_error_code='LEASE_EXHAUSTED'
   where environment=p_environment and kind=p_kind and attempts>=12
     and (state='queued' or (state='processing' and lease_until<=now_at));
  if exists(select 1 from billing_private.jobs where environment=p_environment and kind=p_kind
    and state='processing' and lease_until>now_at) then return null; end if;
  select * into j from billing_private.jobs where environment=p_environment and kind=p_kind
    and attempts<12 and ((state='queued' and next_attempt_at<=now_at)
      or (state='processing' and lease_until<=now_at))
    order by next_attempt_at,id limit 1 for update skip locked;
  if not found then return null; end if;
  update billing_private.jobs set state='processing',attempts=attempts+1,
    lease_id=gen_random_uuid(),lease_until=now_at+interval '180 seconds',finished_at=null
    where id=j.id returning * into j;
  return jsonb_build_object('id',j.id::text,'leaseId',j.lease_id,'kind',j.kind,'eventKey',j.job_key,
    'eventType',j.event_type,'paymentId',j.payment_id,'storeId',j.store_id);
end $$;
revoke all on function public.billing_claim_job(text,text) from public,anon,authenticated;
grant execute on function public.billing_claim_job(text,text) to service_role;

create function public.billing_finish_job(p_environment text,p_job bigint,p_lease uuid,p_result text,p_code text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare j billing_private.jobs%rowtype; now_at timestamptz:=clock_timestamp(); final_state text;
begin
  if p_result is null or p_result not in ('done','retry','quarantine')
    or (p_result='done' and p_code is not null)
    or (p_result<>'done' and (p_code is null or p_code not in ('PAYMENT_RECONCILE','EFFECT_RETRY','IDENTITY_MISMATCH','INVALID_AMOUNT','INVALID_DUE_DATE','STATUS_REVIEW')))
    then raise exception 'BILLING_FINISH_INVALID'; end if;
  select * into j from billing_private.jobs where id=p_job and environment=p_environment
    and state='processing' and lease_id=p_lease and lease_until>now_at for update;
  if not found then return false; end if;
  final_state:=case when p_result='done' then 'done'
    when p_result='quarantine' or j.attempts>=12 then 'quarantined' else 'queued' end;
  update billing_private.jobs set state=final_state,lease_id=null,lease_until=null,last_error_code=p_code,
    next_attempt_at=case when final_state='queued' then now_at+make_interval(secs=>least(3600,15*power(2,least(j.attempts-1,8)))::double precision) else next_attempt_at end,
    finished_at=case when final_state in ('done','quarantined') then now_at else null end
    where id=j.id;
  return true;
end $$;
revoke all on function public.billing_finish_job(text,bigint,uuid,text,text) from public,anon,authenticated;
grant execute on function public.billing_finish_job(text,bigint,uuid,text,text) to service_role;

-- Both outbox rows commit/rollback with the ORIGINAL financial transaction.
-- txid+store coalesces charge and contract triggers within one transaction.
create function billing_private.enqueue_projections(p_environment text,p_store uuid)
returns void language sql security invoker set search_path='' as $$
  insert into billing_private.jobs(environment,kind,job_key,store_id)
  select p_environment,k,'store:'||p_store::text||':'||txid_current()::text,p_store
  from (values('domain'),('google_feed')) as kinds(k)
  on conflict(environment,kind,job_key) do nothing
$$;
revoke all on function billing_private.enqueue_projections(text,uuid) from public,anon,authenticated;
grant execute on function billing_private.enqueue_projections(text,uuid) to service_role;

create function billing_private.charge_projection_trigger()
returns trigger language plpgsql security invoker set search_path='' as $$
declare env text;
begin
  if TG_OP='UPDATE' then
    if old.status is not distinct from new.status then return new; end if;
  end if;
  if new.entitlement_id is null then raise exception 'BILLING_OUTBOX_CONTRACT_REQUIRED'; end if;
  select provider_environment into env from public.subscriptions where id=new.entitlement_id and store_id=new.store_id;
  if env is null then raise exception 'BILLING_OUTBOX_CONTRACT_REQUIRED'; end if;
  perform billing_private.enqueue_projections(env,new.store_id);
  return new;
end $$;
revoke all on function billing_private.charge_projection_trigger() from public,anon,authenticated;
grant execute on function billing_private.charge_projection_trigger() to service_role;
create trigger roberto_billing_charge_outbox after insert or update of status on public.billing_charges
  for each row execute function billing_private.charge_projection_trigger();

create function billing_private.contract_projection_trigger()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if (old.status,old.paid_until,old.canceled_at,old.cancel_at_period_end,old.grace_until,old.cancellation_confirmed_at)
     is distinct from
     (new.status,new.paid_until,new.canceled_at,new.cancel_at_period_end,new.grace_until,new.cancellation_confirmed_at)
  then perform billing_private.enqueue_projections(new.provider_environment,new.store_id); end if;
  return new;
end $$;
revoke all on function billing_private.contract_projection_trigger() from public,anon,authenticated;
grant execute on function billing_private.contract_projection_trigger() to service_role;
create trigger roberto_billing_contract_outbox after update of status,paid_until,canceled_at,cancel_at_period_end,grace_until,cancellation_confirmed_at
  on public.subscriptions for each row execute function billing_private.contract_projection_trigger();
create function public.billing_durable_release_marker()
returns text language sql stable security invoker set search_path='' as $
  select 'roberto-billing-durable-v1'::text
$;
revoke all on function public.billing_durable_release_marker() from public,anon,authenticated;
grant execute on function public.billing_durable_release_marker() to service_role;
commit;
