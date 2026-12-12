-- CANDIDATO conjunto: Adão 07 fornece as tabelas; Adão 11 define source_job_id
-- bigint explícito, NOT NULL, FK validada e UNIQUE. Não instalar versão GENERATED.
begin;
set local lock_timeout='5s';
-- Projection is transactionally downstream of the single original payment RPC.
-- observation_sequence is a serialized verified-read revision, NOT Asaas's revision.
-- Adão must interpret provider_revision as this internal sequence for Asaas.
create function billing_private.project_commercial_observation()
returns trigger language plpgsql security invoker set search_path='' as $$
declare j billing_private.jobs%rowtype; s public.subscriptions%rowtype; c public.billing_charges%rowtype;
 coverage commercial_private.coverage%rowtype; previous commercial_private.financial_observations%rowtype;
 state_value text; disposition_value text; refund integer; evidence text; next_month date; period_end date;
begin
 if new.contract_id is null then return new; end if;
 select * into strict j from billing_private.jobs where id=new.job_id;
 select * into strict s from public.subscriptions where id=new.contract_id and provider_environment=j.environment;
 select * into c from public.billing_charges where provider_payment_id=new.payment_id and entitlement_id=s.id
   and store_id=s.store_id and due_on=new.due_on and amount_cents=new.amount_cents;
 if not found then return new; end if; -- no manufactured invoice
 if new.result='applied' then
   perform commercial_private.bind_verified_contract(s.id,new.job_id);
 end if;
 if not exists(select 1 from commercial_private.contract_bindings b where b.contract_id=s.id
   and b.store_id=s.store_id and b.environment=j.environment and b.account_id=j.account_id) then
   if exists(select 1 from commercial_private.contract_bindings b where b.contract_id=s.id)
   then raise exception 'COMMERCIAL_ACCOUNT_IDENTITY_CONFLICT'; end if;
   return new;
 end if;
 select * into coverage from commercial_private.coverage where contract_id=s.id and charge_id=new.payment_id;
 -- Only an authoritative paid charge creates an interval. Never fill a gap via paid_until.
 if coverage.id is null then
   if new.result<>'applied' or new.provider_status not in ('CONFIRMED','RECEIVED') or c.status<>'paid'
      or coalesce(new.refund_done_cents,0)<>0 or new.amount_cents<>new.original_amount_cents then return new; end if;
   next_month:=(date_trunc('month',c.due_on::timestamp)+interval '1 month')::date;
   period_end:=case when s.kind<>'plan' and s.billing_anchor_day is not null then
     next_month+least(s.billing_anchor_day::int,extract(day from (next_month+interval '1 month - 1 day'))::int)-1
     else (c.due_on+interval '1 month')::date end;
   insert into commercial_private.coverage(store_id,contract_id,environment,account_id,charge_id,start_on,end_exclusive)
     values(s.store_id,s.id,j.environment,j.account_id::text,new.payment_id,c.due_on,period_end)
     returning * into coverage;
 end if;
 if coverage.environment<>j.environment or coverage.account_id<>j.account_id::text or coverage.store_id<>s.store_id
   or coverage.start_on<>c.due_on then raise exception 'COMMERCIAL_COVERAGE_SCOPE_DENIED'; end if;
 select * into previous from commercial_private.financial_observations where coverage_id=coverage.id
   order by provider_revision desc limit 1;
 -- Preserve exact source evidence; the fenced ledger adjudicates cumulative refund regressions.
 refund:=coalesce(new.refund_done_cents,0);
 state_value:=case
   when new.adjudication_code is not null then 'pending'
   when new.provider_status='REFUNDED' and refund=new.amount_cents and c.status='reversed' then 'refunded'
   when new.provider_status in ('CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE','AWAITING_CHARGEBACK_REVERSAL') then 'disputed'
   when refund>0 and refund<new.amount_cents then 'partially_refunded'
   when new.provider_status in ('CONFIRMED','RECEIVED') and new.result='applied' and c.status='paid' then 'confirmed'
   else 'pending' end;
 disposition_value:=case
   when state_value='refunded' or previous.disposition='revoke' then 'revoke'
   when state_value='confirmed' and refund=0 and previous.disposition is distinct from 'revoke'
       and not exists(select 1 from jsonb_array_elements(new.refund_items) item where item->>'status'='PENDING')
       and (previous.refunded_cents is null or previous.refunded_cents=0) then 'retain'
   else 'review' end;
 -- A late/stale pending observation cannot undo prior paid evidence; record review rather than extend coverage.
 -- A recovered dispute may retain only on a new confirmed provider read and no completed refund.
 -- A completed refund is never recredited by this projection.
 evidence:='roberto-observation:'||new.job_id::text;
 insert into commercial_private.financial_observations(coverage_id,source_job_id,provider_revision,state,disposition,
   gross_cents,refunded_cents,evidence_id,observed_at,compensates_id)
 values(coverage.id,new.job_id,new.observation_sequence,state_value,disposition_value,new.amount_cents,refund,evidence,new.observed_at,
   case when previous.id is not null and previous.disposition='review' and disposition_value='retain' then previous.id else null end)
 ; -- A duplicate source is an invariant violation; do not hide conflicting provenance.
 return new;
end $$;
revoke all on function billing_private.project_commercial_observation() from public,anon,authenticated,service_role;
create trigger roberto_project_commercial_observation after insert on billing_private.observations
 for each row execute function billing_private.project_commercial_observation();

-- Adão's adapter may verify projection completion, never create coverage using caller dates.
create function public.commercial_project_verified_charge(p_job bigint,p_start date,p_end date,p_store uuid,p_contract uuid,
 p_environment text,p_account text,p_charge text)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from billing_private.observations o join billing_private.jobs j on j.id=o.job_id
   join commercial_private.coverage c on c.contract_id=o.contract_id and c.charge_id=o.payment_id
   join commercial_private.financial_observations f on f.coverage_id=c.id
     and f.source_job_id=o.job_id and f.provider_revision=o.observation_sequence
  where o.job_id=p_job and j.kind='payment' and c.start_on=p_start and c.end_exclusive=p_end
    and c.store_id=p_store and c.contract_id=p_contract and c.environment=p_environment
    and c.account_id=p_account and j.account_id::text=p_account and j.environment=p_environment
    and c.charge_id=p_charge)
$$;
revoke all on function public.commercial_project_verified_charge(bigint,date,date,uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.commercial_project_verified_charge(bigint,date,date,uuid,uuid,text,text,text) to service_role;
-- No service-role direct writing of commercial economic projections.
-- The fenced SECURITY DEFINER owns the transaction and invokes these triggers.
revoke insert,update,delete on commercial_private.coverage,commercial_private.financial_observations,
 commercial_private.contract_bindings from service_role;
revoke execute on function commercial_private.bind_verified_contract(uuid,bigint) from service_role;
create function public.billing_commercial_release_marker() returns text
language sql stable security invoker set search_path='' as $$
 select case when to_regclass('commercial_private.coverage') is not null
   and to_regclass('commercial_private.financial_observations') is not null
   and to_regclass('commercial_private.contract_bindings') is not null
   and to_regprocedure('commercial_private.bind_verified_contract(uuid,bigint)') is not null
   and to_regprocedure('commercial_private.project_verified_charge(bigint,date,date)') is null
   and to_regprocedure('public.billing_quote_target(uuid,uuid,text,uuid,uuid,boolean)') is not null
   and to_regprocedure('public.billing_quote_evidence(uuid,uuid,text,uuid,uuid)') is not null
   and exists(
      select 1 from pg_attribute a
      join pg_attribute origin on origin.attrelid=to_regclass('billing_private.observations') and origin.attname='job_id'
      where a.attrelid=to_regclass('commercial_private.financial_observations')
        and a.attname='source_job_id' and a.atttypid='bigint'::regtype
        and a.attnotnull and a.attgenerated='' and a.attidentity='' and not a.attisdropped
        and exists(select 1 from pg_constraint fk where fk.conrelid=a.attrelid and fk.contype='f'
          and fk.conkey=array[a.attnum] and fk.confrelid=origin.attrelid
          and fk.confkey=array[origin.attnum] and fk.convalidated)
        and exists(select 1 from pg_constraint uq join pg_index ix on ix.indexrelid=uq.conindid
          where uq.conrelid=a.attrelid and uq.contype in ('u','p') and uq.conkey=array[a.attnum]
            and uq.convalidated and not uq.condeferrable and ix.indisunique and ix.indisvalid and ix.indisready)
   )
   and not has_table_privilege('service_role','commercial_private.financial_observations','INSERT')
   and not has_table_privilege('service_role','commercial_private.coverage','INSERT')
   and exists(select 1 from pg_trigger where tgrelid=to_regclass('commercial_private.financial_observations')
       and tgname='commercial_projection_source_guard' and tgenabled in ('O','A') and not tgisinternal)
   and exists(select 1 from pg_trigger where tgrelid=to_regclass('billing_private.observations')
       and tgname='roberto_z_confirm_quote_observation' and tgenabled in ('O','A') and not tgisinternal)
   and to_regprocedure('public.commercial_project_verified_charge(bigint,date,date,uuid,uuid,text,text,text)') is not null
   and exists(select 1 from pg_trigger where tgrelid='billing_private.observations'::regclass
      and tgname='roberto_project_commercial_observation' and tgenabled in ('O','A'))
 then 'roberto-adao-atomic-v3' else 'incomplete' end
$$;
revoke all on function public.billing_commercial_release_marker() from public,anon,authenticated;
grant execute on function public.billing_commercial_release_marker() to service_role;
commit;
