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
commit;
