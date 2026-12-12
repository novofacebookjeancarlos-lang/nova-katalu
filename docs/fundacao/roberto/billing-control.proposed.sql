-- PROPOSTA: somente após as propostas V2, banco descartável inicialmente.
begin;
set local lock_timeout='5s';
create table billing_private.replay_audit (
 operation_id uuid primary key, actor_id uuid not null,
 original_job bigint not null references billing_private.jobs(id),
 replay_job bigint not null references billing_private.jobs(id),
 reason_code text not null check(reason_code in ('PROVIDER_CORRECTED','IDENTITY_VERIFIED','INCIDENT_RECOVERY')),
 requested_at timestamptz not null default clock_timestamp()
);
alter table billing_private.replay_audit enable row level security;
revoke all on billing_private.replay_audit from public,anon,authenticated,service_role;

-- Strict MFA plus current session and account guard; no actor passed from browser.
create function billing_private.require_replay_admin() returns uuid
language plpgsql security invoker set search_path='' as $$
declare actor uuid:=auth.uid(); sid text:=auth.jwt()->>'session_id';
begin
 if actor is null or sid is null or auth.jwt()->>'aal' is distinct from 'aal2'
  or not public.control_account_allowed() or not public.is_platform_admin()
  or not exists(select 1 from auth.sessions where id::text=sid and user_id=actor)
 then raise insufficient_privilege; end if;
 return actor;
end $$;
revoke all on function billing_private.require_replay_admin() from public,anon,authenticated,service_role;

create function public.billing_request_replay(p_job bigint,p_operation uuid,p_reason text)
returns text language plpgsql security definer set search_path='' as $$
declare actor uuid:=billing_private.require_replay_admin(); j billing_private.jobs%rowtype;
 old billing_private.replay_audit%rowtype; replay bigint;
begin
 if p_operation is null or p_reason is null or p_reason not in ('PROVIDER_CORRECTED','IDENTITY_VERIFIED','INCIDENT_RECOVERY') then raise exception 'REPLAY_INVALID'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_operation::text,0));
 select * into old from billing_private.replay_audit where operation_id=p_operation;
 if found then
   if old.actor_id=actor and old.original_job=p_job and old.reason_code=p_reason then return old.replay_job::text; end if;
   raise exception 'REPLAY_COLLISION';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('billing-replay:'||actor::text,0));
 if (select count(*) from billing_private.replay_audit where actor_id=actor and requested_at>clock_timestamp()-interval '5 minutes')>=10
 then raise exception 'REPLAY_RATE_LIMIT';end if;
 select * into j from billing_private.jobs where id=p_job and state='quarantined' and kind='payment' for update;
 if not found or not exists(select 1 from public.platform_billing_environment where singleton and environment=j.environment)
 then raise exception 'REPLAY_NOT_ALLOWED'; end if;
 insert into billing_private.jobs(environment,account_id,kind,job_key,event_type,payment_id)
 values(j.environment,j.account_id,'payment','replay-v2:'||p_operation::text,'PAYMENT_RECONCILE',j.payment_id)
 returning id into replay;
 insert into billing_private.replay_audit(operation_id,actor_id,original_job,replay_job,reason_code)
 values(p_operation,actor,j.id,replay,p_reason);
 return replay::text;
end $$;
revoke all on function public.billing_request_replay(bigint,uuid,text) from public,anon,service_role;
grant execute on function public.billing_request_replay(bigint,uuid,text) to authenticated;

create index billing_replay_actor_time on billing_private.replay_audit(actor_id,requested_at desc);
create function public.billing_queue_health() returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=billing_private.require_replay_admin(); snapshot jsonb;
begin
 select coalesce(jsonb_agg(to_jsonb(rows)),'[]'::jsonb) into snapshot from (
  select j.environment,j.kind,j.state,count(*) as total,max(j.attempts) as max_attempts,
    min(j.received_at) as oldest_received_at,min(j.next_attempt_at) as next_attempt_at
  from billing_private.jobs j join public.platform_billing_environment cfg on cfg.singleton and cfg.environment=j.environment
  group by j.environment,j.kind,j.state
 ) rows;
 return snapshot;
end $$;
revoke all on function public.billing_queue_health() from public,anon,service_role;
grant execute on function public.billing_queue_health() to authenticated;
-- Aggregate latest verified observations only; never count a webhook or an existing contract as revenue.
-- This is observed gross receipt, not Asaas available/net settlement or complete historical accounting.
create function public.billing_finance_overview_v3() returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=billing_private.require_replay_admin(); snapshot jsonb;
begin
 with cfg as (select environment from public.platform_billing_environment where singleton),
 latest as (
   select distinct on(j.account_id,o.payment_id) o.*,j.environment,j.account_id
   from billing_private.observations o join billing_private.jobs j on j.id=o.job_id join cfg on cfg.environment=j.environment
   order by j.account_id,o.payment_id,o.observation_sequence desc
 ), receipts as (
   select coalesce(sum(amount_cents) filter(where provider_status='RECEIVED' and result='applied' and contract_id is not null),0) gross_recurring_received,
     coalesce(sum(amount_cents) filter(where provider_status='RECEIVED' and result='applied' and topup_id is not null),0) gross_topup_received,
     coalesce(sum(amount_cents) filter(where provider_status='CONFIRMED' and result='applied'),0) confirmed_not_received,
     coalesce(sum(refund_done_cents),0) completed_refunds_latest,
     count(*) filter(where provider_status in ('CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE','AWAITING_CHARGEBACK_REVERSAL')) disputes,
     count(*) filter(where result='review' or result='observed') needs_review
   from latest
 ), contracts as (
   select coalesce(sum(s.monthly_cents) filter(where s.provider_id is not null and s.status in ('active','late','pending')
       and not s.cancel_at_period_end and s.canceled_at is null),0) contracted_monthly_cents,
     count(*) filter(where s.kind='plan') plans,
     count(*) filter(where s.kind<>'plan' and s.status<>'canceled') addons,
     count(*) filter(where s.status in ('late','suspended')) delinquent_or_suspended
   from public.subscriptions s join cfg on cfg.environment=s.provider_environment
 ), open_charges as (
   select count(*) filter(where c.status in ('pending','late')) open_invoices,
     coalesce(sum(c.amount_cents) filter(where c.status in ('pending','late')),0) open_invoice_cents
   from public.billing_charges c join public.subscriptions s on s.id=c.entitlement_id join cfg on cfg.environment=s.provider_environment
 )
 select to_jsonb(receipts)||to_jsonb(contracts)||to_jsonb(open_charges)||jsonb_build_object(
   'scope','verified_durable_observations_only','currency','BRL','asOf',clock_timestamp())
 into snapshot from receipts cross join contracts cross join open_charges;
 return snapshot;
end $$;
revoke all on function public.billing_finance_overview_v3() from public,anon,service_role;
grant execute on function public.billing_finance_overview_v3() to authenticated;

-- Control reuses the same scoped inbox, never submits a financial status or amount.
-- Request audit and enqueue share one transaction. A queued job is NOT a completed settlement.
create function public.billing_control_request_observation(p_payment text,p_reason text)
returns text language plpgsql security definer set search_path='' as $$
declare actor uuid:=billing_private.require_replay_admin(); cfg record; shop uuid; job bigint;
begin
 if p_payment is null or p_payment !~ '^pay_[a-zA-Z0-9_]{1,145}$'
   or coalesce(length(trim(p_reason)),0) not between 5 and 300 then raise exception 'BILLING_CONTROL_INVALID';end if;
 select a.environment,a.account_id into strict cfg from billing_private.accounts a
  join public.platform_billing_environment e on e.singleton and e.environment=a.environment;
 select ch.store_id into strict shop from public.billing_charges ch join public.subscriptions s
  on s.id=ch.entitlement_id and s.store_id=ch.store_id
  where ch.provider_payment_id=p_payment and s.provider_environment=cfg.environment and s.provider_id is not null;
 perform pg_advisory_xact_lock(hashtextextended('billing-control:'||actor::text,0));
 if (select count(*) from control_private.account_operations
     where actor_id=actor and action='reconcile_payment' and outcome='requested'
       and occurred_at>clock_timestamp()-interval '5 minutes')>=10 then raise exception 'BILLING_CONTROL_RATE_LIMIT';end if;
 perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(cfg.environment,cfg.account_id,p_payment)::text,0));
 select id into job from billing_private.jobs where environment=cfg.environment and account_id=cfg.account_id
  and kind='payment' and payment_id=p_payment and state in ('queued','processing') order by id limit 1;
 if job is null then
  insert into billing_private.jobs(environment,account_id,kind,job_key,event_type,payment_id)
  values(cfg.environment,cfg.account_id,'payment','control-v3:'||gen_random_uuid()::text,'PAYMENT_RECONCILE',p_payment)
  returning id into job;
 end if;
 perform public.control_account_log(shop,'reconcile_payment',trim(p_reason),'requested');
 return job::text;
end $$;
revoke all on function public.billing_control_request_observation(text,text) from public,anon,service_role;
grant execute on function public.billing_control_request_observation(text,text) to authenticated;

-- Control refund requests are provider-side actions; local settlement only follows this evidence.
create function public.billing_control_refund_applied(p_payment text) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=billing_private.require_replay_admin();
begin
 return exists(select 1 from billing_private.accounts a join public.platform_billing_environment cfg
    on cfg.singleton and cfg.environment=a.environment
   join public.billing_charges c on c.provider_payment_id=p_payment and c.status='reversed'
   join public.subscriptions s on s.id=c.entitlement_id and s.store_id=c.store_id and s.provider_environment=a.environment
   join lateral (select o.* from billing_private.observations o join billing_private.jobs j on j.id=o.job_id
     where o.payment_id=c.provider_payment_id and o.contract_id=s.id and j.environment=a.environment and j.account_id=a.account_id
     order by o.observation_sequence desc limit 1) f on true
   where f.result='applied' and f.provider_status='REFUNDED' and f.refund_done_cents=f.amount_cents and f.adjudication_code is null);
end $$;
revoke all on function public.billing_control_refund_applied(text) from public,anon,service_role;
grant execute on function public.billing_control_refund_applied(text) to authenticated;

-- Preserve the existing Control pagination, filters and response shape. With durable
-- accounts, webhook rows come from the authoritative scoped inbox, never legacy retry flags.
create or replace function public.control_billing_reconciliation(page_number integer, queue_filter text default 'all')
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise insufficient_privilege;end if;
 if exists(select 1 from billing_private.accounts a join public.platform_billing_environment cfg
  on cfg.singleton and cfg.environment=a.environment) then perform billing_private.require_replay_admin();end if;
 if coalesce(page_number,0) not between 1 and 10000 or coalesce(queue_filter,'') not in ('all','webhook','pending','release')
 then raise exception 'Filtro inválido';end if;
 return (
  with context as (
   select environment,(now() at time zone 'America/Sao_Paulo')::date as today
   from public.platform_billing_environment where singleton
  ), durable_context as (
   select a.environment,a.account_id from billing_private.accounts a join context cfg on cfg.environment=a.environment
  ), durable_jobs as (
   select distinct on(j.payment_id) j.payment_id,j.state,j.received_at,j.finished_at,o.result
   from billing_private.jobs j join durable_context cfg on cfg.environment=j.environment and cfg.account_id=j.account_id
   left join billing_private.observations o on o.job_id=j.id
   where j.kind='payment' and (j.state in ('queued','processing') or
     ((j.state='quarantined' or o.result in ('observed','review')) and not exists(
       select 1 from billing_private.observations newer join billing_private.jobs nj on nj.id=newer.job_id
       where newer.payment_id=j.payment_id and nj.environment=j.environment and nj.account_id=j.account_id
       and newer.result='applied' and ((o.job_id is not null and newer.observation_sequence>o.observation_sequence)
        or (o.job_id is null and newer.observed_at>=coalesce(j.finished_at,j.received_at))))))
   order by j.payment_id,(j.state in ('queued','processing')) desc,j.received_at desc,j.id desc
  ), charges as (
   select ch.*,s.slug,b.provider_id
   from context cfg join public.subscriptions b on b.provider_environment=cfg.environment and b.provider_id is not null
   join public.billing_charges ch on ch.entitlement_id=b.id and ch.store_id=b.store_id
   join public.stores s on s.id=ch.store_id
  ), items as (
   select e.payment_id as id,'webhook'::text as reason,e.payment_id,c.slug,c.status,c.amount_cents,c.due_on,
    e.observed_at as attention_since,c.provider_payment_id is not null as can_reconcile,1 as priority
   from context cfg join control_private.asaas_webhook_retries e on e.environment=cfg.environment and not e.resolved
   left join charges c on c.provider_payment_id=e.payment_id
   where not exists(select 1 from durable_context) and (c.observed_at is null or c.observed_at<=e.observed_at)
   union all
   select j.payment_id,'webhook',j.payment_id,c.slug,
    case when j.state='quarantined' or j.result in ('observed','review') then 'review' else c.status end,
    c.amount_cents,c.due_on,j.received_at,c.provider_payment_id is not null,1
   from durable_jobs j left join charges c on c.provider_payment_id=j.payment_id
   union all
   select ch.provider_payment_id,'pending',ch.provider_payment_id,ch.slug,ch.status,ch.amount_cents,ch.due_on,
    ch.due_on::timestamp at time zone 'America/Sao_Paulo',true,3
   from charges ch cross join context cfg
   where ch.status in ('pending','late') and ch.due_on<cfg.today
   union all
   select coalesce(paid.provider_payment_id,'contract:'||b.id::text),'release',paid.provider_payment_id,s.slug,
    paid.status,paid.amount_cents,paid.due_on,coalesce(paid.observed_at,st.updated_at),
    paid.provider_payment_id is not null,2
   from context cfg join public.subscriptions b on b.provider_environment=cfg.environment and b.kind='plan'
   join public.personalized_contract_state st on st.contract_id=b.id and st.store_id=b.store_id
   join public.stores s on s.id=b.store_id
   left join lateral (
    select ch.provider_payment_id,ch.status,ch.amount_cents,ch.due_on,ch.observed_at
    from public.billing_charges ch where ch.entitlement_id=b.id and ch.store_id=s.id and ch.status='paid'
     and (ch.due_on+interval '1 month')::date-1>=cfg.today
    order by ch.due_on desc,ch.observed_at desc limit 1
   ) paid on true
   where s.suspended_at is null and b.canceled_at is null and b.status<>'canceled'
    and not exists(select 1 from control_private.account_blocks a where a.user_id=s.owner_id)
    and ((paid.provider_payment_id is not null
      and personalized_private.billing_state(s.id) in ('preparing','support_locked','grace_public','grace_panel','unavailable'))
     or (st.updated_at<=now()-interval '2 hours' and personalized_private.billing_state(s.id)='preparing'))
  ), filtered as materialized (
   select distinct on(i.id) i.* from items i
   where queue_filter='all' or i.reason=queue_filter order by i.id,i.priority
  )
  select jsonb_build_object('total',(select count(*) from filtered),'rows',coalesce((
   select jsonb_agg(to_jsonb(page) order by page.priority,page.attention_since,page.id) from (
    select * from filtered order by priority,attention_since,id limit 30 offset ((page_number-1)*30)
   ) page
  ),'[]'::jsonb))
 );
end $$;
revoke all on function public.control_billing_reconciliation(integer,text) from public,anon;
grant execute on function public.control_billing_reconciliation(integer,text) to authenticated;

commit;
