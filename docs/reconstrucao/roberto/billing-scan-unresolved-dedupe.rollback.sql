-- Rollback of 20261206235901_billing_scan_unresolved_dedupe.sql only.
-- Restores the exact pre-change billing_finish_scan function definition captured
-- from official PostgreSQL (read-only) on 2026-12-06. No job, quarantine,
-- billing_charges, approvals, wallet, or secrets are updated.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE OR REPLACE FUNCTION public.billing_finish_scan(p_environment text, p_account uuid, p_id bigint, p_lease uuid, p_ids text[], p_next_offset integer, p_code text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r billing_private.scan_targets%rowtype; pay text; job_key_value text;
begin
 select * into r from billing_private.scan_targets where id=p_id and environment=p_environment
   and account_id=p_account and lease_id=p_lease and lease_until>clock_timestamp() for update;
 if not found or r.lease_until<=clock_timestamp() then return false; end if;
 if p_code is not null and p_code not in ('SCAN_RETRY','SCAN_UNCERTAIN','SCAN_RATE_LIMIT') then raise exception 'SCAN_INVALID'; end if;
 if p_code is null then
   if p_ids is null or cardinality(p_ids)>25 or p_next_offset is null or p_next_offset<0
      or p_next_offset>1000000 or (p_next_offset<>0 and p_next_offset<=r.page_offset)
      then raise exception 'SCAN_INVALID'; end if;
   foreach pay in array p_ids loop
     if pay is null or pay !~ '^pay_[a-zA-Z0-9_]{1,145}$' then raise exception 'SCAN_INVALID'; end if;
     job_key_value:='scan-v2:'||encode(sha256(convert_to(jsonb_build_array(r.id,p_lease,pay)::text,'UTF8')),'hex');
     insert into billing_private.jobs(environment,account_id,kind,job_key,event_type,payment_id)
     values(p_environment,p_account,'payment',job_key_value,'PAYMENT_RECONCILE',pay)
     on conflict(provider,environment,account_id,kind,job_key) do nothing;
   end loop;
 end if;
 update billing_private.scan_targets set lease_id=null,lease_until=null,
   page_offset=case when p_code is null then p_next_offset else page_offset end,
   attempts=case when p_code is null then 0 else least(attempts+1,20) end,
   next_check_at=clock_timestamp()+case when p_code is not null then
      make_interval(secs=>least(21600,60*power(2,least(r.attempts,8))*(0.75+random()*0.5))::double precision)
     when p_next_offset>0 then interval '1 second'
     when r.kind='topup' then interval '1 hour'
     else interval '1 day' end,
   last_error_code=p_code where id=r.id;
 return true;
end $function$;
COMMIT;
