-- Execute ONLY in Eva's disposable PG17, after pg-finance-effects-04.sql.
-- Reuse actual fenced fixture observations; never insert fabricated financial proof.
\set ON_ERROR_STOP on
begin;
do $$
declare n integer; last_disposition text;
begin
 if (select environment from public.platform_billing_environment where singleton)<>'sandbox' then
   raise exception 'disposable sandbox fixture required';
 end if;
 -- Inspect physical definition too; a generated column or unvalidated FK is a release failure.
 if not exists(select 1 from pg_attribute a where a.attrelid='commercial_private.financial_observations'::regclass
   and a.attname='source_job_id' and a.attnotnull and a.attgenerated='' and a.attidentity='' and a.atttypid='bigint'::regtype)
 then raise exception 'source_job_id must be explicit and required';end if;
 if public.billing_commercial_release_marker() is distinct from 'roberto-adao-atomic-v3' then
   raise exception 'integrated financial schema incomplete';
 end if;
 select count(*) into n from commercial_private.contract_bindings b
 join public.subscriptions s on s.id=b.contract_id
 where s.provider_id='sub_eva_finance' and b.environment='sandbox'
   and b.account_id='91000000-0000-4000-8000-000000000001'::uuid;
 if n<>1 then raise exception 'verified historical binding missing';end if;
 select count(*) into n from commercial_private.financial_observations f
 join billing_private.observations o on o.job_id=f.source_job_id
 where o.payment_id='pay_eva_race' and f.provider_revision=o.observation_sequence;
 if n<6 then raise exception 'verified projection provenance incomplete: %',n;end if;
 if exists(select 1 from commercial_private.financial_observations f
 join billing_private.observations o on o.job_id=f.source_job_id
 where o.payment_id='pay_eva_race' and f.provider_revision<>o.observation_sequence)
 then raise exception 'job identity used as revision';end if;
 select f.disposition into last_disposition from commercial_private.financial_observations f
 join billing_private.observations o on o.job_id=f.source_job_id
 where o.payment_id='pay_eva_race' order by o.observation_sequence desc limit 1;
 if last_disposition is distinct from 'revoke' then raise exception 'full refund must revoke coverage';end if;
 if exists(select 1 from commercial_private.financial_observations f
 join billing_private.observations o on o.job_id=f.source_job_id
 where o.payment_id='pay_eva_race' and o.result in ('observed','review') and f.disposition='retain')
 then raise exception 'unresolved observation retained rights';end if;
 if exists(select 1 from commercial_private.financial_observations f
 join billing_private.observations o on o.job_id=f.source_job_id
 where o.payment_id='pay_eva_race' and (f.refunded_cents<>coalesce(o.refund_done_cents,0) or f.gross_cents<>o.amount_cents
   or f.observed_at<>o.observed_at)) then raise exception 'projection does not match exact source fact';end if;
 if has_table_privilege('service_role','commercial_private.financial_observations','INSERT')
 then raise exception 'parallel projection writer enabled';end if;
 if to_regprocedure('commercial_private.project_verified_charge(bigint,date,date)') is not null
 then raise exception 'obsolete projection writer remains';end if;
end $$;
rollback;
