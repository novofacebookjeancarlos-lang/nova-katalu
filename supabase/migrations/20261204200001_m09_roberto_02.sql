-- PROPOSTA ROBERTO. NÃO APLICAR NO BANCO OFICIAL SEM INVENTÁRIO/EVA E APROVAÇÃO.
-- Instalar somente em banco descartável inicialmente. A fila não é autoridade financeira.
begin;
set local lock_timeout='5s';
create schema billing_private;
revoke all on schema billing_private from public,anon,authenticated;
grant usage on schema billing_private to service_role;

-- A single verified platform account per environment; no automatic account reassignment.
create table billing_private.accounts (
 environment text primary key check(environment in ('sandbox','production')),
 account_id uuid not null,
 wallet_id uuid not null,
 unique(environment,account_id)
);
alter table billing_private.accounts enable row level security;
revoke all on billing_private.accounts from public,anon,authenticated;
grant select on billing_private.accounts to service_role;

create table billing_private.provider_cooldown (
 environment text not null, account_id uuid not null, retry_at timestamptz not null,
 primary key(environment,account_id),
 foreign key(environment,account_id) references billing_private.accounts(environment,account_id)
);
alter table billing_private.provider_cooldown enable row level security;
revoke all on billing_private.provider_cooldown from public,anon,authenticated;
grant select,insert,update on billing_private.provider_cooldown to service_role;
create function public.billing_pause_provider(p_environment text,p_account uuid,p_seconds integer)
returns void language sql security invoker set search_path='' as $$
 insert into billing_private.provider_cooldown as c(environment,account_id,retry_at)
 values(p_environment,p_account,clock_timestamp()+make_interval(secs=>greatest(60,least(43200,coalesce(p_seconds,60)))))
 on conflict(environment,account_id) do update set retry_at=greatest(c.retry_at,excluded.retry_at)
$$;
revoke all on function public.billing_pause_provider(text,uuid,integer) from public,anon,authenticated;
grant execute on function public.billing_pause_provider(text,uuid,integer) to service_role;

create table billing_private.jobs (
  id bigint generated always as identity primary key,
  environment text not null check(environment in ('sandbox','production')),
  provider text not null default 'asaas' check(provider='asaas'),
  account_id uuid not null,
  kind text not null check(kind in ('payment','domain','google_feed')),
  job_key text not null check(length(job_key) between 1 and 150),
  event_type text,
  payment_id text,
  store_id uuid,
  state text not null default 'queued' check(state in ('queued','processing','done','quarantined')),
  attempts integer not null default 0 check(attempts between 0 and 12),
  received_at timestamptz not null default clock_timestamp(),
  last_attempt_at timestamptz,
  next_attempt_at timestamptz not null default clock_timestamp(),
  lease_id uuid,
  lease_until timestamptz,
  finished_at timestamptz,
  last_error_code text check(last_error_code in ('PAYMENT_RECONCILE','EFFECT_RETRY','IDENTITY_MISMATCH','INVALID_AMOUNT','INVALID_DUE_DATE','STATUS_REVIEW','LEASE_EXHAUSTED','LEGACY_REVIEW','EFFECT_DISABLED','RATE_LIMIT')),
  foreign key(environment,account_id) references billing_private.accounts(environment,account_id),
  unique(provider,environment,account_id,kind,job_key),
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

create function public.billing_account_matches(p_environment text,p_account uuid,p_wallet uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from billing_private.accounts where environment=p_environment
 and account_id=p_account and wallet_id=p_wallet)
$$;
revoke all on function public.billing_account_matches(text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.billing_account_matches(text,uuid,uuid) to service_role;

create function public.billing_enqueue_asaas(p_environment text,p_account uuid,p_event_key text,p_event_type text,p_payment_id text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  if not exists(select 1 from public.platform_billing_environment where singleton and environment=p_environment)
    or not exists(select 1 from billing_private.accounts where environment=p_environment and account_id=p_account)
    or p_event_key is null or p_event_key !~ '^[!-~]{1,150}$'
    or p_event_key ~ '^(reconcile|trial|cancel-snapshot|scan-v2|replay-v2|poll-v3|asaas):'
    or p_event_type is null or length(p_event_type)>100 or p_event_type !~ '^PAYMENT_[A-Z_0-9]+$'
    or p_payment_id is null or p_payment_id !~ '^pay_[a-zA-Z0-9_]{1,145}$'
  then raise exception 'BILLING_INBOX_INVALID'; end if;
  insert into billing_private.jobs(environment,account_id,kind,job_key,event_type,payment_id)
    values(p_environment,p_account,'payment',p_event_key,p_event_type,p_payment_id)
    on conflict(provider,environment,account_id,kind,job_key) do nothing;
  -- Same event id with changed identity is not a legitimate replay.
  if not exists(select 1 from billing_private.jobs where environment=p_environment and account_id=p_account and kind='payment'
    and job_key=p_event_key and event_type=p_event_type and payment_id=p_payment_id)
  then raise exception 'BILLING_EVENT_COLLISION'; end if;
  return true;
end $$;
revoke all on function public.billing_enqueue_asaas(text,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.billing_enqueue_asaas(text,uuid,text,text,text) to service_role;

-- Closing admission acknowledges only previously persisted exact deliveries.
create function public.billing_existing_asaas(p_environment text,p_account uuid,p_event_key text,p_event_type text,p_payment_id text)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from billing_private.jobs where environment=p_environment and account_id=p_account
  and kind='payment' and job_key=p_event_key and event_type=p_event_type and payment_id=p_payment_id)
$$;
revoke all on function public.billing_existing_asaas(text,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.billing_existing_asaas(text,uuid,text,text,text) to service_role;

-- Claim one job per resource, not one per environment. A partial unique index is
-- the final race guard; SKIP LOCKED lets unrelated resources progress.
create unique index billing_jobs_live_payment on billing_private.jobs(environment,account_id,payment_id)
 where kind='payment' and state='processing';
create unique index billing_jobs_live_projection on billing_private.jobs(environment,account_id,kind,store_id)
 where kind<>'payment' and state='processing';

create function public.billing_claim_job(p_environment text,p_account uuid,p_kind text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j billing_private.jobs%rowtype; now_at timestamptz:=clock_timestamp();
begin
  if p_kind is null or p_kind not in ('payment','domain','google_feed')
    or not exists(select 1 from public.platform_billing_environment where singleton and environment=p_environment)
    or not exists(select 1 from billing_private.accounts where environment=p_environment and account_id=p_account)
    then raise exception 'BILLING_QUEUE_INVALID'; end if;
  if p_kind='payment' and exists(select 1 from billing_private.provider_cooldown where environment=p_environment
     and account_id=p_account and retry_at>now_at) then return null; end if;
  -- Retire expired leases in a bounded batch; never wait for a locked financial commit.
  with expired as (
    select id from billing_private.jobs where environment=p_environment and account_id=p_account
      and kind=p_kind and state='processing' and lease_until<=now_at
    order by lease_until,id limit 32 for update skip locked
  )
  update billing_private.jobs q set state=case when q.attempts>=12 then 'quarantined' else 'queued' end,
    finished_at=case when q.attempts>=12 then now_at else null end,
    next_attempt_at=now_at,lease_id=null,lease_until=null,last_error_code='LEASE_EXHAUSTED'
    from expired where q.id=expired.id;
  select q.* into j from billing_private.jobs q where q.environment=p_environment and q.account_id=p_account
    and q.kind=p_kind and q.attempts<12 and q.state='queued' and q.next_attempt_at<=now_at
    and not exists(select 1 from billing_private.jobs active where active.environment=q.environment
      and active.account_id=q.account_id and active.kind=q.kind and active.state='processing'
      and ((q.kind='payment' and active.payment_id=q.payment_id) or
           (q.kind<>'payment' and active.store_id=q.store_id)))
    order by case when q.event_type in ('PAYMENT_CONFIRMED','PAYMENT_RECEIVED','PAYMENT_REFUNDED') then 0 else 1 end,
      q.next_attempt_at,q.id limit 1 for update of q skip locked;
  if not found then return null; end if;
  begin
    update billing_private.jobs set state='processing',attempts=attempts+1,last_attempt_at=now_at,
      lease_id=gen_random_uuid(),lease_until=now_at+interval '180 seconds',finished_at=null
      where id=j.id returning * into j;
  exception when unique_violation then return null; end;
  return jsonb_build_object('id',j.id::text,'leaseId',j.lease_id,'kind',j.kind,'eventKey',j.job_key,
    'eventType',j.event_type,'paymentId',j.payment_id,'storeId',j.store_id,'accountId',j.account_id,'attempts',j.attempts);
end $$;
revoke all on function public.billing_claim_job(text,uuid,text) from public,anon,authenticated;
grant execute on function public.billing_claim_job(text,uuid,text) to service_role;

create function public.billing_finish_job(p_environment text,p_account uuid,p_job bigint,p_lease uuid,p_result text,p_code text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare j billing_private.jobs%rowtype; now_at timestamptz:=clock_timestamp(); final_state text;
begin
  if p_result is null or p_result not in ('done','retry','quarantine')
    or (p_result='done' and p_code is not null)
    or (p_result<>'done' and (p_code is null or p_code not in ('PAYMENT_RECONCILE','EFFECT_RETRY','IDENTITY_MISMATCH','INVALID_AMOUNT','INVALID_DUE_DATE','STATUS_REVIEW','LEGACY_REVIEW','EFFECT_DISABLED','RATE_LIMIT')))
    then raise exception 'BILLING_FINISH_INVALID'; end if;
  select * into j from billing_private.jobs where id=p_job and environment=p_environment and account_id=p_account
    and state='processing' and lease_id=p_lease and lease_until>now_at for update;
  if not found then return false; end if;
  if j.lease_until<=clock_timestamp() then return false; end if;
  -- Payment success must use the atomic apply RPC, not generic completion.
  if j.kind='payment' and p_result='done' then raise exception 'BILLING_FENCED_APPLY_REQUIRED'; end if;
  final_state:=case when p_result='done' then 'done'
    when p_result='quarantine' or j.attempts>=12 then 'quarantined' else 'queued' end;
  update billing_private.jobs set state=final_state,lease_id=null,lease_until=null,last_error_code=p_code,
    next_attempt_at=case when final_state='queued' then now_at+make_interval(secs=>least(3600,15*power(2,least(j.attempts-1,8))*(0.75+random()*0.5))::double precision) else next_attempt_at end,
    finished_at=case when final_state in ('done','quarantined') then now_at else null end
    where id=j.id;
  return true;
end $$;
revoke all on function public.billing_finish_job(text,uuid,bigint,uuid,text,text) from public,anon,authenticated;
grant execute on function public.billing_finish_job(text,uuid,bigint,uuid,text,text) to service_role;

-- Both outbox rows commit/rollback with the ORIGINAL financial transaction.
-- txid+store coalesces charge and contract triggers within one transaction.
create function billing_private.enqueue_projections(p_environment text,p_store uuid)
returns void language sql security invoker set search_path='' as $$
  insert into billing_private.jobs(environment,account_id,kind,job_key,store_id)
  select p_environment,a.account_id,k,'store:'||p_store::text||':'||txid_current()::text,p_store
  from billing_private.accounts a cross join (values('domain'),('google_feed')) as kinds(k)
  where a.environment=p_environment
  on conflict(provider,environment,account_id,kind,job_key) do nothing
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
  -- Historical/unlinked charges must not abort legitimate writes. Reconcile linkage separately.
  if new.entitlement_id is null then return new; end if;
  select provider_environment into env from public.subscriptions where id=new.entitlement_id and store_id=new.store_id;
  if env is null then return new; end if;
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
-- Admission needs only the inbox and identity registry; downstream maintenance never forces a lost ACK.
create function public.billing_inbox_release_marker()
returns text language sql stable security invoker set search_path='' as $$
 select case when to_regclass('billing_private.jobs') is not null
   and to_regclass('billing_private.accounts') is not null
   and to_regprocedure('public.billing_enqueue_asaas(text,uuid,text,text,text)') is not null
   and to_regprocedure('public.billing_account_matches(text,uuid,uuid)') is not null
 then 'roberto-inbox-v3' else 'incomplete' end
$$;
revoke all on function public.billing_inbox_release_marker() from public,anon,authenticated;
grant execute on function public.billing_inbox_release_marker() to service_role;
create function public.billing_durable_release_marker()
returns text language sql stable security invoker set search_path='' as $$
  select case when to_regprocedure('public.billing_request_observation(text,uuid,text)') is not null
    and to_regprocedure('billing_private.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz)') is not null
    and to_regprocedure('billing_private.ai_observe_topup(uuid,text,text,integer,text,text)') is not null
    and to_regprocedure('public.billing_apply_fenced_payment(text,uuid,bigint,uuid,jsonb)') is not null
    and to_regprocedure('public.billing_claim_job(text,uuid,text)') is not null
    and to_regprocedure('public.billing_finish_job(text,uuid,bigint,uuid,text,text)') is not null
    and to_regprocedure('public.billing_enqueue_asaas(text,uuid,text,text,text)') is not null
    and to_regprocedure('public.billing_account_matches(text,uuid,uuid)') is not null
    and to_regprocedure('public.billing_pause_provider(text,uuid,integer)') is not null
    and to_regclass('billing_private.observations') is not null
    and to_regclass('billing_private.accounts') is not null
    and exists(select 1 from pg_trigger where tgrelid='public.billing_charges'::regclass and tgname='roberto_billing_charge_outbox' and tgenabled in ('O','A'))
    and exists(select 1 from pg_trigger where tgrelid='public.subscriptions'::regclass and tgname='roberto_billing_contract_outbox' and tgenabled in ('O','A'))
    and to_regprocedure('billing_private.apply_ai_topup_observation(uuid,bigint,text,text,integer,boolean,text,text)') is not null
    and to_regprocedure('public.billing_bind_recovered_subscription(text,uuid,bigint,uuid,jsonb)') is not null
    and to_regprocedure('public.billing_request_cancellation_v3(uuid,uuid,text,uuid)') is not null
    and to_regprocedure('public.billing_claim_cancellation_v3(uuid,text,uuid)') is not null
    and to_regprocedure('public.billing_cancellation_ready_v3(uuid,text,uuid,uuid,jsonb)') is not null
    and to_regprocedure('public.billing_confirm_cancellation_v3(uuid,text,uuid,uuid,text,boolean)') is not null
    and to_regprocedure('public.billing_finance_overview_v3()') is not null
    and to_regprocedure('public.billing_seed_scan(text,uuid,text)') is not null
    and to_regprocedure('public.billing_claim_scan(text,uuid)') is not null
    and to_regprocedure('public.billing_finish_scan(text,uuid,bigint,uuid,text[],integer,text)') is not null
    and to_regprocedure('public.billing_request_replay(bigint,uuid,text)') is not null
    and to_regprocedure('public.billing_queue_health()') is not null
    then 'roberto-billing-durable-v3'::text else 'roberto-billing-durable-v3-incomplete'::text end
$$;
revoke all on function public.billing_durable_release_marker() from public,anon,authenticated;
grant execute on function public.billing_durable_release_marker() to service_role;
-- Append-only verified observations, not a second charge/wallet authority.
create table billing_private.observations (
 job_id bigint primary key references billing_private.jobs(id),
 observation_sequence bigint generated always as identity unique,
 observed_at timestamptz not null,
 due_on date not null,
 payment_id text not null,
 contract_id uuid,
 topup_id uuid,
 provider_status text not null check(length(provider_status) between 1 and 64),
 amount_cents integer not null check(amount_cents>0),
 original_amount_cents integer not null check(original_amount_cents>0),
 refund_done_cents integer check(refund_done_cents between 0 and amount_cents),
 refund_items jsonb not null check(jsonb_typeof(refund_items)='array' and jsonb_array_length(refund_items)<=100),
 adjudication_code text check(adjudication_code in ('INCONSISTENT_REFUND_HISTORY')),
 result text not null check(result in ('applied','observed','review')),
 check(not (contract_id is not null and topup_id is not null))
);
create index billing_observation_payment_history on billing_private.observations(payment_id,observation_sequence desc);
alter table billing_private.observations enable row level security;
revoke all on billing_private.observations from public,anon,authenticated;
grant select on billing_private.observations to service_role;
revoke insert,update,delete on billing_private.observations from service_role;

-- Move the original financial RPCs, keeping their implementation and authority intact.
-- The only public legacy wrappers reject direct settlement once an account is bound.
alter function public.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz)
 set schema billing_private;
alter function public.ai_observe_topup(uuid,text,text,integer,text,text)
 set schema billing_private;
revoke all on function billing_private.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz)
 from public,anon,authenticated,service_role;
revoke all on function billing_private.ai_observe_topup(uuid,text,text,integer,text,text)
 from public,anon,authenticated,service_role;

create function public.apply_billing_snapshot(event_key text,subscription_key text,payment_key text,
 amount integer,due date,outcome text,observation timestamptz)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from billing_private.accounts) then raise exception 'BILLING_FENCED_APPLY_REQUIRED'; end if;
 return billing_private.apply_billing_snapshot(event_key,subscription_key,payment_key,amount,due,outcome,observation);
end $$;
revoke all on function public.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz) from public,anon,authenticated;
grant execute on function public.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz) to service_role;

create function public.ai_observe_topup(topup uuid,payment text,customer text,cents integer,environment text,provider_status text)
returns text language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from billing_private.accounts) then raise exception 'BILLING_FENCED_APPLY_REQUIRED'; end if;
 return billing_private.ai_observe_topup(topup,payment,customer,cents,environment,provider_status);
end $$;
revoke all on function public.ai_observe_topup(uuid,text,text,integer,text,text) from public,anon,authenticated;
grant execute on function public.ai_observe_topup(uuid,text,text,integer,text,text) to service_role;

-- Polling/start paths may request a fresh observation, never submit a financial outcome.
-- Coalesce outstanding work and limit repeated polling of the same resource.
create function public.billing_request_observation(p_environment text,p_account uuid,p_payment_id text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare k text;
begin
 if p_payment_id is null or p_payment_id !~ '^pay_[a-zA-Z0-9_]{1,145}$'
 or not exists(select 1 from billing_private.accounts a join public.platform_billing_environment c
   on c.singleton and c.environment=a.environment where a.environment=p_environment and a.account_id=p_account)
 then raise exception 'BILLING_INBOX_INVALID'; end if;
 perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(p_environment,p_account,p_payment_id)::text,0));
 if exists(select 1 from billing_private.jobs where environment=p_environment and account_id=p_account
   and kind='payment' and payment_id=p_payment_id and
   (state in ('queued','processing') or (state='done' and received_at>clock_timestamp()-interval '30 seconds'
     and exists(select 1 from billing_private.observations o where o.job_id=billing_private.jobs.id and o.result='applied')))) then return true; end if;
 k:='poll-v3:'||gen_random_uuid()::text;
 insert into billing_private.jobs(environment,account_id,kind,job_key,event_type,payment_id)
 values(p_environment,p_account,'payment',k,'PAYMENT_RECONCILE',p_payment_id);
 return true;
end $$;
revoke all on function public.billing_request_observation(text,uuid,text) from public,anon,authenticated;
grant execute on function public.billing_request_observation(text,uuid,text) to service_role;
create index billing_jobs_resource_history on billing_private.jobs(environment,account_id,payment_id,received_at desc)
 where kind='payment';

-- No HTTP inside this transaction. Lock the lease row, verify identities again,
-- write through the existing economic RPC, persist evidence and complete atomically.
create function public.billing_apply_fenced_payment(p_environment text,p_account uuid,p_job bigint,p_lease uuid,p_snapshot jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare j billing_private.jobs%rowtype; sub public.subscriptions%rowtype; topup public.ai_topups%rowtype;
 st text; outcome text; result text:='review'; topup_result text; amount integer; refunded integer;
 observed timestamptz; evt text; contract uuid; topup_key uuid; refund_items jsonb; calculated_refund bigint; original_amount integer;
 expected integer; shop uuid; last_evidence billing_private.observations%rowtype; needs_confirmation boolean; pending_refund boolean; max_refunded integer; adjudication text;
begin
 select * into j from billing_private.jobs where id=p_job and environment=p_environment and account_id=p_account
   and kind='payment' and state='processing' and lease_id=p_lease and lease_until>clock_timestamp() for update;
 if not found then return 'lease_lost'; end if;
 if j.lease_until<=clock_timestamp() then return 'lease_lost'; end if;
 perform 1 from public.platform_billing_environment where singleton and environment=p_environment for share;
 if not found
   or p_snapshot->>'paymentId' is distinct from j.payment_id
   or p_snapshot->>'customer' is null or p_snapshot->>'customer' !~ '^cus_[a-zA-Z0-9_]+$'
   or p_snapshot->>'currency' is distinct from 'BRL'
   or p_snapshot->>'method' is distinct from 'PIX'
   then raise exception 'BILLING_IDENTITY_MISMATCH'; end if;
 amount:=(p_snapshot->>'amountCents')::integer; refunded:=(p_snapshot->>'refundDoneCents')::integer;
 original_amount:=(p_snapshot->>'originalAmountCents')::integer;
 observed:=(p_snapshot->>'observedAt')::timestamptz; st:=p_snapshot->>'status';
 refund_items:=p_snapshot->'refundItems';
 if amount is null or amount<=0 or original_amount is null or original_amount<=0 or observed is null or observed<j.last_attempt_at-interval '5 seconds'
   or observed>clock_timestamp()+interval '5 seconds' or st is null or st !~ '^[A-Z_0-9]{1,64}$'
   or refund_items is null or jsonb_typeof(refund_items)<>'array'
   or jsonb_array_length(refund_items)>100 or (refunded is not null and (refunded<0 or refunded>amount))
   then raise exception 'BILLING_INVALID_SNAPSHOT'; end if;
 -- Accept only sanitized refund components; no description, receipt URL or customer payload.
 if exists(select 1 from jsonb_array_elements(refund_items) item
   where jsonb_typeof(item)<>'object' or (item-'status'-'cents')<>'{}'::jsonb
   or item->>'status' is null or item->>'status' not in ('DONE','PENDING','CANCELLED')
   or jsonb_typeof(item->'cents') is distinct from 'number'
   or (item->>'cents')::numeric<=0 or (item->>'cents')::numeric>2147483647
   or trunc((item->>'cents')::numeric)<>(item->>'cents')::numeric)
 then raise exception 'BILLING_INVALID_REFUNDS'; end if;
 select coalesce(sum((item->>'cents')::bigint) filter(where item->>'status'='DONE'),0)
 into calculated_refund from jsonb_array_elements(refund_items) item;
 if (refunded is null and jsonb_array_length(refund_items)>0)
   or (refunded is not null and refunded<>calculated_refund) then raise exception 'BILLING_INVALID_REFUNDS'; end if;
 pending_refund:=exists(select 1 from jsonb_array_elements(refund_items) item where item->>'status'='PENDING');
 select o.* into last_evidence from billing_private.observations o join billing_private.jobs old_job on old_job.id=o.job_id
 where o.payment_id=j.payment_id and old_job.environment=j.environment and old_job.account_id=j.account_id
 order by o.observation_sequence desc limit 1;
 -- No provider-wide monotonic revision documented. Serialize fresh GETs per resource and
 -- never decrease cumulative DONE refunds on a newer local observation.
 select coalesce(max(o.refund_done_cents),0) into max_refunded from billing_private.observations o
 join billing_private.jobs old_job on old_job.id=o.job_id
 where o.payment_id=j.payment_id and old_job.environment=j.environment and old_job.account_id=j.account_id
   and o.adjudication_code is null;
 if coalesce(refunded,0)<max_refunded then
   st:='INCONSISTENT_REFUND_HISTORY';adjudication:=st;
 end if;
 needs_confirmation:=last_evidence.result in ('review','observed') or last_evidence.provider_status in
   ('CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE','AWAITING_CHARGEBACK_REVERSAL','REFUND_REQUESTED','REFUND_IN_PROGRESS');
 -- Event identity scoped by provider/account/environment; hash avoids delimiter collisions.
 evt:='asaas:v2:'||encode(sha256(convert_to(jsonb_build_array(p_environment,p_account,j.job_key)::text,'UTF8')),'hex');
 if p_snapshot->>'subscription' is not null then
   -- Preserve the original lock order: shop advisory lock before subscription row.
   select store_id into shop from public.subscriptions where provider_id=p_snapshot->>'subscription'
     and provider_environment=p_environment;
   if shop is null then raise exception 'BILLING_UNLINKED_PAYMENT'; end if;
   perform personalized_private.lock_shop(shop);
   select * into sub from public.subscriptions where provider_id=p_snapshot->>'subscription'
     and provider_environment=p_environment and store_id=shop for update;
   if not found then raise exception 'BILLING_UNLINKED_PAYMENT'; end if;
   if sub.customer_ref is distinct from p_snapshot->>'customer' then raise exception 'BILLING_IDENTITY_MISMATCH'; end if;
   contract:=sub.id;
   if exists(select 1 from public.billing_charges c where c.provider_payment_id=j.payment_id
      and (c.entitlement_id is distinct from contract or c.store_id is distinct from sub.store_id
      or c.amount_cents<>amount or c.due_on is distinct from (p_snapshot->>'dueDate')::date))
      then raise exception 'BILLING_IDENTITY_MISMATCH'; end if;
   expected:=sub.monthly_cents;
   if sub.kind='plan' then
      expected:=personalized_private.expected_plan_amount(sub.id,sub.store_id,j.payment_id,(p_snapshot->>'dueDate')::date,expected);
   elsif (p_snapshot->>'dueDate')::date<sub.first_due_on then raise exception 'BILLING_IDENTITY_MISMATCH'; end if;
   if expected is distinct from amount then raise exception 'BILLING_INVALID_AMOUNT'; end if;
   -- The existing RPC checks the versioned expected amount and locks the contract.
   -- Do not classify dispute or partial refund as a definitive reversal.
   outcome:=case st when 'PENDING' then 'pending' when 'AWAITING_RISK_ANALYSIS' then 'pending'
      when 'OVERDUE' then 'late' when 'CONFIRMED' then 'paid' when 'RECEIVED' then 'paid'
      when 'REFUNDED' then 'reversed' when 'DELETED' then 'canceled' else null end;
   if outcome='paid' and original_amount<>amount then raise exception 'BILLING_INVALID_AMOUNT'; end if;
   if outcome='paid' and (coalesce(refunded,0)>0 or pending_refund) then outcome:=null; end if;
   -- A first positive read after dispute only records evidence; require a subsequent
   -- distinct fenced GET. The local sequence is evidence order, not provider version.
   if outcome='paid' and needs_confirmation and not (last_evidence.result='observed'
     and last_evidence.provider_status in ('CONFIRMED','RECEIVED') and last_evidence.adjudication_code is null
     and coalesce(last_evidence.refund_done_cents,0)=0
     and not exists(select 1 from jsonb_array_elements(last_evidence.refund_items) item where item->>'status'='PENDING')) then
      outcome:=null;result:='observed';
   end if;
   if st in ('REFUND_REQUESTED','REFUND_IN_PROGRESS','CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE','AWAITING_CHARGEBACK_REVERSAL')
      or (st in ('CONFIRMED','RECEIVED','PARTIALLY_REFUNDED') and refunded>0 and refunded<amount)
      or (st in ('CONFIRMED','RECEIVED') and pending_refund)
      then if outcome is null then result:='observed'; end if; end if;
   if outcome='reversed' and refunded is distinct from amount then outcome:=null; end if;
   if st='INCONSISTENT_REFUND_HISTORY' then outcome:=null;result:='review'; end if;
   if outcome is not null then
     if not billing_private.apply_billing_snapshot(evt,sub.provider_id,j.payment_id,amount,
       (p_snapshot->>'dueDate')::date,outcome,observed) then raise exception 'BILLING_SNAPSHOT_REJECTED'; end if;
     -- Legacy SQL never restores reversed->paid. Preserve a review, do not lie about recovery.
     if exists(select 1 from public.billing_charges c where c.provider_payment_id=j.payment_id
       and c.entitlement_id=contract and c.status=outcome) then result:='applied';
     -- An ignored stale observation cannot authorize a fresh projection.
     elsif outcome in ('pending','late','canceled') and exists(select 1 from public.billing_charges c
       where c.provider_payment_id=j.payment_id and c.entitlement_id=contract and c.status='paid') then result:='observed'; end if;
   end if;
 elsif p_snapshot->>'externalReference' ~ '^katalu-ai-[0-9a-fA-F-]{36}$' then
   select * into topup from public.ai_topups where id=substring(p_snapshot->>'externalReference' from 11)::uuid for update;
   if not found then raise exception 'BILLING_UNLINKED_PAYMENT'; end if;
   if topup.provider_environment<>p_environment or topup.customer_ref is distinct from p_snapshot->>'customer'
     or topup.amount_cents<>amount or (topup.provider_id is not null and topup.provider_id<>j.payment_id)
     then raise exception 'BILLING_IDENTITY_MISMATCH'; end if;
   topup_key:=topup.id;
   if original_amount<>amount then raise exception 'BILLING_INVALID_AMOUNT'; end if;
   result:=billing_private.apply_ai_topup_observation(topup.id,j.id,j.payment_id,st,refunded,pending_refund,
     last_evidence.provider_status,last_evidence.result);

 end if;
 if j.lease_until<=clock_timestamp() then raise exception 'BILLING_LEASE_LOST';end if;
 insert into billing_private.observations(job_id,observed_at,due_on,payment_id,contract_id,topup_id,provider_status,
   amount_cents,original_amount_cents,refund_done_cents,refund_items,adjudication_code,result)
 values(j.id,observed,(p_snapshot->>'dueDate')::date,j.payment_id,contract,topup_key,p_snapshot->>'status',amount,original_amount,refunded,refund_items,adjudication,result);
 if j.lease_until<=clock_timestamp() then raise exception 'BILLING_LEASE_LOST';end if;
 update billing_private.jobs set state=case when result in ('applied','observed') then 'done' else 'quarantined' end,
   finished_at=clock_timestamp(),lease_id=null,lease_until=null,
   last_error_code=case when result in ('applied','observed') then null else 'LEGACY_REVIEW' end where id=j.id;
 return result;
end $$;
revoke all on function public.billing_apply_fenced_payment(text,uuid,bigint,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.billing_apply_fenced_payment(text,uuid,bigint,uuid,jsonb) to service_role;
commit;
