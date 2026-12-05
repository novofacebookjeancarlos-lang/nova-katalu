-- Candidate only: Eva coordinates installation. No economic mutation.
create table billing_private.webhook_classifications (
 environment text not null, account_id uuid not null, event_key text not null,
 event_type text not null, payment_id text,
 classification text not null check(classification in ('non_payment','collision')),
 recorded_at timestamptz not null default clock_timestamp(),
 foreign key(environment,account_id) references billing_private.accounts(environment,account_id),
 unique nulls not distinct(environment,account_id,event_key,event_type,payment_id,classification)
);
alter table billing_private.webhook_classifications enable row level security;
revoke all on billing_private.webhook_classifications from public,anon,authenticated,service_role;
create function public.billing_admit_asaas(p_environment text,p_account uuid,p_event_key text,p_event_type text,p_payment_id text)
returns text language plpgsql security definer set search_path='' as $$
declare classification text;
begin
 if not exists(select 1 from public.platform_billing_environment where singleton and environment=p_environment)
 or not exists(select 1 from billing_private.accounts where environment=p_environment and account_id=p_account)
 or p_event_key is null or p_event_key !~ '^[!-~]{1,150}$'
 or p_event_key ~ '^(reconcile|trial|cancel-snapshot|scan-v2|replay-v2|poll-v3|control-v3|asaas):'
 or p_event_type is null or p_event_type !~ '^[A-Z][A-Z_0-9]{0,99}$'
 or (p_event_type like 'PAYMENT\_%' and (p_payment_id is null or p_payment_id !~ '^pay_[a-zA-Z0-9_]{1,145}$'))
 or (p_event_type not like 'PAYMENT\_%' and p_payment_id is not null)
 then raise exception 'BILLING_INBOX_INVALID'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_environment||':'||p_account::text||':'||p_event_key,0));
 if exists(select 1 from billing_private.webhook_classifications c where c.environment=p_environment and c.account_id=p_account and c.event_key=p_event_key and c.classification='non_payment') then
   if exists(select 1 from billing_private.webhook_classifications c where c.environment=p_environment and c.account_id=p_account and c.event_key=p_event_key and c.classification='non_payment' and c.event_type=p_event_type and c.payment_id is not distinct from p_payment_id) then return 'classified'; end if;
   classification:='collision';
 elsif p_payment_id is null then
   classification:=case when exists(select 1 from billing_private.jobs j where j.environment=p_environment and j.account_id=p_account and j.kind='payment' and j.job_key=p_event_key) then 'collision' else 'non_payment' end;
 else
   begin
     perform public.billing_enqueue_asaas(p_environment,p_account,p_event_key,p_event_type,p_payment_id);
     return 'queued';
   exception when raise_exception then
     if sqlerrm<>'BILLING_EVENT_COLLISION' then raise; end if;
     classification:='collision';
   end;
 end if;
 insert into billing_private.webhook_classifications(environment,account_id,event_key,event_type,payment_id,classification)
 values(p_environment,p_account,p_event_key,p_event_type,p_payment_id,classification) on conflict do nothing;
 return case when classification='collision' then 'collision' else 'classified' end;
end $$;
revoke all on function public.billing_admit_asaas(text,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.billing_admit_asaas(text,uuid,text,text,text) to service_role;

-- Retire direct RPCs even before account binding. Keep private functions invoked
-- only by the fenced transaction. Revoke admission primitive from external adapters.
revoke execute on function public.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz) from public,anon,authenticated,service_role;
revoke execute on function public.ai_observe_topup(uuid,text,text,integer,text,text) from public,anon,authenticated,service_role;
revoke execute on function public.request_upgrade_cancellation(uuid,uuid) from public,anon,authenticated,service_role;
revoke execute on function public.confirm_upgrade_cancellation(uuid,text) from public,anon,authenticated,service_role;
revoke execute on function public.billing_enqueue_asaas(text,uuid,text,text,text) from public,anon,authenticated,service_role;
create function public.billing_single_admission_ready()
returns boolean language sql stable security definer set search_path='' as $$
 select to_regclass('billing_private.webhook_classifications') is not null
  and has_function_privilege('service_role','public.billing_admit_asaas(text,uuid,text,text,text)','EXECUTE')
  and not has_function_privilege('service_role','public.billing_enqueue_asaas(text,uuid,text,text,text)','EXECUTE')
  and not has_function_privilege('service_role','public.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz)','EXECUTE')
  and not has_function_privilege('service_role','public.ai_observe_topup(uuid,text,text,integer,text,text)','EXECUTE')
  and not has_function_privilege('service_role','public.request_upgrade_cancellation(uuid,uuid)','EXECUTE')
  and not has_function_privilege('service_role','public.confirm_upgrade_cancellation(uuid,text)','EXECUTE')
$$;
revoke all on function public.billing_single_admission_ready() from public,anon,authenticated;
grant execute on function public.billing_single_admission_ready() to service_role;
