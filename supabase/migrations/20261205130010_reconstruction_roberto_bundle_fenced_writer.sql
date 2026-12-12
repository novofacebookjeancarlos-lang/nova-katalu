-- Candidate: replace the existing private writer and fenced dispatcher, do not create another writer.
BEGIN;
CREATE OR REPLACE FUNCTION billing_private.apply_billing_snapshot(event_key text,subscription_key text,payment_key text,
 amount integer,due date,outcome text,observation timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b commercial_private.operation_payment_bindings%ROWTYPE; s public.subscriptions%ROWTYPE; coverage date; renewal date;
BEGIN
 SELECT * INTO b FROM commercial_private.operation_payment_bindings WHERE provider_payment_id=payment_key;
 IF NOT FOUND OR b.charge_cents<>amount OR b.coverage_from<>due OR outcome NOT IN ('pending','paid','late','reversed','canceled')
 THEN RETURN false;END IF;
 SELECT * INTO STRICT s FROM public.subscriptions WHERE id=b.subscription_id AND store_id=b.store_id
  AND kind='plan' AND provider_id=subscription_key AND provider_environment=b.environment FOR UPDATE;
 INSERT INTO public.billing_events(event_id,provider_payment_id) VALUES(event_key,payment_key) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN EXISTS(SELECT 1 FROM public.billing_events e WHERE e.event_id=event_key AND e.provider_payment_id=payment_key);END IF;
 INSERT INTO public.billing_charges AS ch(provider_payment_id,store_id,amount_cents,due_on,status,observed_at,entitlement_id)
 VALUES(payment_key,s.store_id,amount,due,outcome,observation,s.id)
 ON CONFLICT(provider_payment_id) DO UPDATE SET status=excluded.status,observed_at=excluded.observed_at
 WHERE ch.store_id=excluded.store_id AND ch.entitlement_id=excluded.entitlement_id
 AND ch.amount_cents=excluded.amount_cents AND ch.due_on=excluded.due_on AND ch.observed_at<=excluded.observed_at
 AND (ch.status NOT IN ('paid','reversed') OR excluded.status='reversed' OR (ch.status='paid' AND excluded.status='paid'));
 IF NOT EXISTS(SELECT 1 FROM public.billing_charges ch WHERE ch.provider_payment_id=payment_key AND ch.store_id=s.store_id
  AND ch.entitlement_id=s.id AND ch.amount_cents=amount AND ch.due_on=due)
 THEN RAISE EXCEPTION 'BILLING_IDENTITY_MISMATCH';END IF;
 -- Proportional receipts never extend or fabricate BASE coverage.
 IF b.kind<>'proportional' AND NOT b.non_entitling THEN
  SELECT max(pb.coverage_until_exclusive)-1 INTO coverage FROM commercial_private.operation_payment_bindings pb
   JOIN public.billing_charges ch ON ch.provider_payment_id=pb.provider_payment_id AND ch.status='paid'
   WHERE pb.subscription_id=s.id AND pb.kind IN ('initial','renewal') AND NOT pb.non_entitling;
  renewal:=CASE WHEN coverage IS NOT NULL THEN coverage+1 ELSE s.first_due_on END;
  UPDATE public.subscriptions SET paid_until=coverage,renewal_due_on=renewal,
    status=CASE WHEN canceled_at IS NOT NULL THEN 'canceled'
     WHEN coverage>=(now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 'active'
     WHEN coverage IS NOT NULL THEN 'suspended'
     WHEN EXISTS(SELECT 1 FROM public.billing_charges ch JOIN commercial_private.operation_payment_bindings pb ON pb.provider_payment_id=ch.provider_payment_id
      WHERE pb.subscription_id=s.id AND pb.kind IN ('initial','renewal') AND ch.status='late') THEN 'late'
     ELSE 'pending' END WHERE id=s.id;
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION billing_private.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
create or replace function public.billing_apply_fenced_payment(p_environment text,p_account uuid,p_job bigint,p_lease uuid,p_snapshot jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare j billing_private.jobs%rowtype; sub public.subscriptions%rowtype; topup public.ai_topups%rowtype;
 b commercial_private.operation_payment_bindings%ROWTYPE; st text; outcome text; result text:='review'; topup_result text; amount integer; refunded integer;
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
 if p_snapshot->>'subscription' is not null OR p_snapshot->>'externalReference' ~ '^katalu-commercial-[0-9a-f-]{36}$' then
   -- Same shop lock and fenced writer for recurring and proportional charges.
   IF p_snapshot->>'subscription' IS NOT NULL THEN
     select store_id into shop from public.subscriptions where provider_id=p_snapshot->>'subscription'
       and provider_environment=p_environment AND kind='plan';
   ELSE
     SELECT o.store_id INTO shop FROM commercial_private.operations o JOIN billing_private.bundle_provider_attempts a ON a.operation_id=o.id
      WHERE o.id=substring(p_snapshot->>'externalReference' from 19)::uuid AND o.environment=p_environment
        AND o.account_id=p_account::text AND a.kind='proportional';
   END IF;
   if shop is null then raise exception 'BILLING_UNLINKED_PAYMENT'; end if;
   perform personalized_private.lock_shop(shop);
   select * into sub from public.subscriptions where kind='plan' and provider_environment=p_environment and store_id=shop for update;
   if not found then raise exception 'BILLING_UNLINKED_PAYMENT'; end if;
   if sub.customer_ref is distinct from p_snapshot->>'customer' then raise exception 'BILLING_IDENTITY_MISMATCH'; end if;
   contract:=sub.id;
   if exists(select 1 from public.billing_charges c where c.provider_payment_id=j.payment_id
      and (c.entitlement_id is distinct from contract or c.store_id is distinct from sub.store_id
      or c.amount_cents<>amount or c.due_on is distinct from (p_snapshot->>'dueDate')::date))
      then raise exception 'BILLING_IDENTITY_MISMATCH'; end if;
   -- A future unconfirmed renewal can be changed by a targeted Asaas PUT. Record
   -- verified pending evidence without freezing the final paid allocation prematurely.
   IF p_snapshot->>'subscription' IS NOT NULL AND (p_snapshot->>'dueDate')::date>sub.first_due_on
     AND st IN ('PENDING','OVERDUE','AWAITING_RISK_ANALYSIS','DELETED')
     AND NOT EXISTS(SELECT 1 FROM commercial_private.operation_payment_bindings WHERE provider_payment_id=j.payment_id)
   THEN
     IF sub.provider_id IS DISTINCT FROM p_snapshot->>'subscription' THEN RAISE EXCEPTION 'BILLING_IDENTITY_MISMATCH';END IF;
     result:='observed';
   ELSE
     b:=billing_private.bind_bundle_payment(p_environment,p_account,sub.id,p_snapshot);
     expected:=b.charge_cents;
     IF expected IS DISTINCT FROM amount THEN RAISE EXCEPTION 'BILLING_INVALID_AMOUNT';END IF;
   END IF;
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
   -- The provider may receive a previously reserved Pix late, even after an
   -- operation failed. Keep the verified monetary evidence but never activate
   -- rights for that operation. The canonical activation trigger ignores failed
   -- operations; Control can reconcile/refund the exact charge.
   IF outcome='paid' AND b.kind='proportional' AND
      ((p_snapshot->>'paidOn') IS NULL OR (p_snapshot->>'paidOn')::date IS DISTINCT FROM b.coverage_from) THEN
     UPDATE commercial_private.operations SET state='failed',updated_at=clock_timestamp()
      WHERE id=b.operation_id AND state IN ('reserved','pending','reconciling');
     IF FOUND THEN
      INSERT INTO commercial_private.audit(store_id,operation_id,event_type,details)
      VALUES(b.store_id,b.operation_id,'late_payment_review',jsonb_build_object('paymentId',j.payment_id,'sourceJobId',j.id,'reason','payment_date_outside_terms'));
     END IF;
   END IF;
   IF b.non_entitling AND outcome='paid' THEN
    INSERT INTO commercial_private.audit(store_id,event_type,details)
    VALUES(sub.store_id,'late_payment_review',jsonb_build_object('paymentId',j.payment_id,'sourceJobId',j.id,'reason','renewal_after_cancellation'));
   END IF;
   if outcome is not null and b.id is not null then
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
create or replace function billing_private.project_commercial_observation()
returns trigger language plpgsql security invoker set search_path='' as $$
declare j billing_private.jobs%rowtype; s public.subscriptions%rowtype; c public.billing_charges%rowtype;
 b commercial_private.operation_payment_bindings%rowtype; coverage commercial_private.coverage%rowtype; previous commercial_private.financial_observations%rowtype;
 state_value text; disposition_value text; refund integer; evidence text; next_month date; period_end date;
begin
 if new.contract_id is null then return new; end if;
 select * into strict j from billing_private.jobs where id=new.job_id;
 select * into strict s from public.subscriptions where id=new.contract_id and provider_environment=j.environment;
 select * into c from public.billing_charges where provider_payment_id=new.payment_id and entitlement_id=s.id
   and store_id=s.store_id and due_on=new.due_on and amount_cents=new.amount_cents;
 if not found then return new; end if; -- no manufactured invoice
 select * into strict b from commercial_private.operation_payment_bindings where provider_payment_id=new.payment_id
  and subscription_id=s.id and store_id=s.store_id and environment=j.environment and account_id=j.account_id::text;
 if b.non_entitling then return new;end if;
 if new.result='applied' then
   perform commercial_private.bind_verified_contract(s.id,new.job_id);
 end if;
 if not exists(select 1 from commercial_private.contract_bindings cb where cb.contract_id=s.id
   and cb.store_id=s.store_id and cb.environment=j.environment and cb.account_id=j.account_id) then
   if exists(select 1 from commercial_private.contract_bindings cb where cb.contract_id=s.id)
   then raise exception 'COMMERCIAL_ACCOUNT_IDENTITY_CONFLICT'; end if;
   return new;
 end if;
 select * into coverage from commercial_private.coverage where contract_id=s.id and charge_id=new.payment_id;
 -- Only an authoritative paid charge creates an interval. Never fill a gap via paid_until.
 if coverage.id is null then
   if new.result<>'applied' or new.provider_status not in ('CONFIRMED','RECEIVED') or c.status<>'paid'
      or coalesce(new.refund_done_cents,0)<>0 or new.amount_cents<>new.original_amount_cents then return new; end if;
   period_end:=b.coverage_until_exclusive;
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

-- Adão canonical activation is the only operation confirmation trigger.
DROP TRIGGER roberto_z_confirm_quote_observation ON billing_private.observations;
DROP FUNCTION billing_private.confirm_quote_observation();
-- Cutover marker requires the exact new schema and revoked public writers.
CREATE OR REPLACE FUNCTION public.billing_commercial_release_marker() RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT CASE WHEN to_regclass('commercial_private.item_coverage') IS NOT NULL
  AND to_regclass('commercial_private.operation_payment_bindings') IS NOT NULL
  AND to_regprocedure('billing_private.bind_bundle_payment(text,uuid,uuid,jsonb)') IS NOT NULL
  AND to_regprocedure('public.billing_bundle_target(uuid,uuid,text,uuid,uuid,boolean)') IS NOT NULL
  AND to_regprocedure('public.billing_price_bundle(uuid,uuid,text,uuid,uuid)') IS NOT NULL
  AND NOT coalesce(has_function_privilege('service_role',to_regprocedure('public.billing_quote_target(uuid,uuid,text,uuid,boolean)'),'EXECUTE'),false)
  AND NOT has_function_privilege('service_role','billing_private.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz)','EXECUTE')
  AND EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='billing_private.observations'::regclass AND tgname='zz_adao_activate_verified_bundle' AND tgenabled IN ('O','A'))
  THEN 'roberto-adao-atomic-v3' ELSE 'incomplete' END
$$;
COMMIT;
