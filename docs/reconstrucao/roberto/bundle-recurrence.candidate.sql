-- Same durable queue and lease; this is a provider command, not a second ledger.
BEGIN;
DO $$
DECLARE c record;
BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='billing_private.jobs'::regclass AND contype='c'
 AND pg_get_constraintdef(oid) LIKE '%kind%' AND pg_get_constraintdef(oid) LIKE '%google_feed%'
 LOOP EXECUTE format('ALTER TABLE billing_private.jobs DROP CONSTRAINT %I',c.conname);END LOOP;
END $$;
ALTER TABLE billing_private.jobs ADD CONSTRAINT billing_jobs_canonical_kind CHECK(kind IN ('payment','domain','google_feed','recurrence'));
ALTER TABLE billing_private.jobs ADD CONSTRAINT billing_jobs_canonical_scope CHECK(
 (kind='payment' AND event_type IS NOT NULL AND event_type ~ '^PAYMENT_[A-Z_0-9]+$' AND payment_id IS NOT NULL AND payment_id ~ '^pay_[a-zA-Z0-9_]{1,145}$' AND store_id IS NULL)
 OR (kind IN ('domain','google_feed','recurrence') AND event_type IS NULL AND payment_id IS NULL AND store_id IS NOT NULL));
create or replace function public.billing_claim_job(p_environment text,p_account uuid,p_kind text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j billing_private.jobs%rowtype; now_at timestamptz:=clock_timestamp();
begin
  if p_kind is null or p_kind not in ('payment','domain','google_feed','recurrence')
    or not exists(select 1 from public.platform_billing_environment where singleton and environment=p_environment)
    or not exists(select 1 from billing_private.accounts where environment=p_environment and account_id=p_account)
    then raise exception 'BILLING_QUEUE_INVALID'; end if;
  if p_kind in ('payment','recurrence') and exists(select 1 from billing_private.provider_cooldown where environment=p_environment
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
    and (q.kind<>'recurrence' or not exists(select 1 from billing_private.jobs earlier
      where earlier.kind='recurrence' and earlier.environment=q.environment and earlier.account_id=q.account_id
      and earlier.store_id=q.store_id and earlier.id<q.id and earlier.state in ('queued','processing')))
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


create or replace function public.billing_finish_job(p_environment text,p_account uuid,p_job bigint,p_lease uuid,p_result text,p_code text)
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
  if j.kind in ('payment','recurrence') and p_result='done' then raise exception 'BILLING_FENCED_APPLY_REQUIRED'; end if;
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


CREATE TABLE billing_private.recurrence_intents(
 job_id bigint PRIMARY KEY REFERENCES billing_private.jobs(id),
 subscription_id uuid NOT NULL REFERENCES public.subscriptions(id),
 provider_id text NOT NULL, customer_id text NOT NULL, due_on date NOT NULL,
 previous_cents integer NOT NULL CHECK(previous_cents>=500),
 next_cents integer NOT NULL CHECK(next_cents>=500),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), verified_at timestamptz
);
ALTER TABLE billing_private.recurrence_intents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON billing_private.recurrence_intents FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION billing_private.enqueue_recurrence(p_environment text,p_account uuid,p_store uuid,p_key text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 INSERT INTO billing_private.jobs(environment,account_id,kind,job_key,store_id)
 VALUES(p_environment,p_account,'recurrence',p_key,p_store)
 ON CONFLICT(provider,environment,account_id,kind,job_key) DO NOTHING
$$;
REVOKE ALL ON FUNCTION billing_private.enqueue_recurrence(text,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;

-- Alphabetical order: after the canonical activation trigger. The transaction
-- either includes the paid allocation AND durable sync request, or rolls back.
CREATE FUNCTION billing_private.request_recurrence_from_evidence() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b commercial_private.operation_payment_bindings%ROWTYPE;
BEGIN
 IF NEW.contract_id IS NULL THEN RETURN NEW;END IF;
 SELECT * INTO b FROM commercial_private.operation_payment_bindings WHERE provider_payment_id=NEW.payment_id AND subscription_id=NEW.contract_id;
 IF FOUND AND (NEW.result='applied' OR NEW.result='observed') THEN
  PERFORM billing_private.enqueue_recurrence(b.environment,b.account_id::uuid,b.store_id,'evidence:'||NEW.job_id::text);
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION billing_private.request_recurrence_from_evidence() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER zzz_roberto_recurrence AFTER INSERT ON billing_private.observations
 FOR EACH ROW EXECUTE FUNCTION billing_private.request_recurrence_from_evidence();

CREATE FUNCTION billing_private.request_scheduled_recurrence() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.subscriptions s WHERE s.id=NEW.contract_id AND s.cancel_at_period_end)
 THEN RAISE EXCEPTION 'BILLING_CANCELLATION_PENDING';END IF;
 IF EXISTS(SELECT 1 FROM commercial_private.financial_quotes f WHERE f.quote_id=NEW.quote_id AND f.mode='next_renewal') THEN
  PERFORM billing_private.enqueue_recurrence(NEW.environment,NEW.account_id::uuid,NEW.store_id,'scheduled:'||NEW.id::text);
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION billing_private.request_scheduled_recurrence() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER roberto_scheduled_recurrence AFTER INSERT ON commercial_private.operations
 FOR EACH ROW EXECUTE FUNCTION billing_private.request_scheduled_recurrence();

CREATE FUNCTION public.billing_recurrence_target(p_environment text,p_account uuid,p_job bigint,p_lease uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j billing_private.jobs%ROWTYPE;s public.subscriptions%ROWTYPE;i billing_private.recurrence_intents%ROWTYPE;
 due date; next_total bigint; scheduled_count integer; scheduled_op uuid; paid_base boolean; cancel_row billing_private.plan_cancellations%ROWTYPE;
BEGIN
 SELECT * INTO STRICT j FROM billing_private.jobs WHERE id=p_job AND environment=p_environment AND account_id=p_account
 AND kind='recurrence' AND state='processing' AND lease_id=p_lease AND lease_until>clock_timestamp() FOR UPDATE;
 PERFORM personalized_private.lock_shop(j.store_id);
 SELECT * INTO STRICT s FROM public.subscriptions WHERE store_id=j.store_id AND kind='plan' AND provider_environment=p_environment FOR UPDATE;
 SELECT * INTO cancel_row FROM billing_private.plan_cancellations WHERE subscription_id=s.id;
 IF FOUND THEN
  IF NOT s.cancel_at_period_end OR cancel_row.store_id<>j.store_id OR cancel_row.environment<>p_environment OR cancel_row.account_id<>p_account
   OR cancel_row.provider_id<>s.provider_id OR cancel_row.customer_id<>s.customer_ref THEN RAISE EXCEPTION 'BILLING_CANCELLATION_SCOPE';END IF;
  RETURN jsonb_build_object('action','cancel','subscriptionId',cancel_row.provider_id,'customerId',cancel_row.customer_id,'shopId',s.store_id,
    'dueOn',cancel_row.cutoff,'operationId',cancel_row.operation_id,'verified',cancel_row.verified_at IS NOT NULL);
 END IF;
 IF s.provider_id IS NULL OR s.customer_ref IS NULL OR s.canceled_at IS NOT NULL OR s.cancel_at_period_end THEN RAISE EXCEPTION 'BILLING_RECURRENCE_UNAVAILABLE';END IF;
 SELECT * INTO i FROM billing_private.recurrence_intents WHERE job_id=j.id;
 IF NOT FOUND THEN
  due:=s.renewal_due_on;
  IF due IS NULL OR due<=(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date THEN RAISE EXCEPTION 'BILLING_RECURRENCE_DUE';END IF;
  SELECT EXISTS(SELECT 1 FROM commercial_private.subscription_items si WHERE si.subscription_id=s.id
    AND si.offer_code LIKE 'plan.%' AND commercial_private.item_paid_at(si.id,due-1)) INTO paid_base;
  IF NOT paid_base THEN RAISE EXCEPTION 'BILLING_RECURRENCE_BASE_NOT_PAID';END IF;
  SELECT coalesce(sum(l.line_cents),0) INTO next_total FROM billing_private.renewal_lines(s.id,p_environment,p_account,due) l;
  IF next_total<500 OR next_total>2147483647 THEN RAISE EXCEPTION 'BILLING_RECURRENCE_AMOUNT';END IF;
  INSERT INTO billing_private.recurrence_intents(job_id,subscription_id,provider_id,customer_id,due_on,previous_cents,next_cents)
  VALUES(j.id,s.id,s.provider_id,s.customer_ref,due,s.monthly_cents,next_total) RETURNING * INTO i;
 END IF;
 IF i.subscription_id<>s.id OR i.provider_id<>s.provider_id OR i.customer_id<>s.customer_ref OR i.due_on<>s.renewal_due_on
 OR s.monthly_cents NOT IN (i.previous_cents,i.next_cents) THEN RAISE EXCEPTION 'BILLING_RECURRENCE_STALE';END IF;
 RETURN jsonb_build_object('subscriptionId',i.provider_id,'customerId',i.customer_id,'shopId',s.store_id,
  'previousCents',i.previous_cents,'nextCents',i.next_cents,'dueOn',i.due_on);
END $$;
REVOKE ALL ON FUNCTION public.billing_recurrence_target(text,uuid,bigint,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_recurrence_target(text,uuid,bigint,uuid) TO service_role;

CREATE FUNCTION public.billing_complete_recurrence(p_environment text,p_account uuid,p_job bigint,p_lease uuid,p_verified_cents integer,p_due_on date)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j billing_private.jobs%ROWTYPE;i billing_private.recurrence_intents%ROWTYPE;s public.subscriptions%ROWTYPE;
BEGIN
 SELECT * INTO j FROM billing_private.jobs WHERE id=p_job AND environment=p_environment AND account_id=p_account
 AND kind='recurrence' AND state='processing' AND lease_id=p_lease AND lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN false;END IF;
 PERFORM personalized_private.lock_shop(j.store_id);
 SELECT * INTO STRICT i FROM billing_private.recurrence_intents WHERE job_id=j.id FOR UPDATE;
 SELECT * INTO STRICT s FROM public.subscriptions WHERE id=i.subscription_id AND store_id=j.store_id AND kind='plan' AND provider_environment=p_environment FOR UPDATE;
 IF p_verified_cents IS DISTINCT FROM i.next_cents OR p_due_on IS DISTINCT FROM i.due_on OR s.provider_id<>i.provider_id OR s.customer_ref<>i.customer_id
 OR s.renewal_due_on<>i.due_on OR s.monthly_cents NOT IN (i.previous_cents,i.next_cents) OR s.canceled_at IS NOT NULL OR s.cancel_at_period_end OR j.lease_until<=clock_timestamp()
 THEN RETURN false;END IF;
 UPDATE public.subscriptions SET monthly_cents=i.next_cents WHERE id=s.id;
 UPDATE billing_private.recurrence_intents SET verified_at=clock_timestamp() WHERE job_id=j.id;
 UPDATE billing_private.jobs SET state='done',finished_at=clock_timestamp(),lease_id=NULL,lease_until=NULL,last_error_code=NULL WHERE id=j.id;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.billing_complete_recurrence(text,uuid,bigint,uuid,integer,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_complete_recurrence(text,uuid,bigint,uuid,integer,date) TO service_role;

-- Replace Adão's audit-only command at its existing public identity.
CREATE OR REPLACE FUNCTION public.commercial_request_cancellation(p_store uuid,p_actor uuid,p_operation uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.subscriptions%ROWTYPE; c billing_private.plan_cancellations%ROWTYPE; a uuid;
 today date:=(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date; cutoff_on date; op record;
BEGIN
 IF p_operation IS NULL OR NOT commercial_private.owner_verified(p_store,p_actor)
 OR coalesce(length(trim(p_reason)),0) NOT BETWEEN 8 AND 240 THEN RAISE EXCEPTION 'COMMERCIAL_CANCEL_DENIED' USING ERRCODE='42501';END IF;
 PERFORM personalized_private.lock_shop(p_store);
 SELECT * INTO STRICT s FROM public.subscriptions WHERE store_id=p_store AND kind='plan' FOR UPDATE;
 SELECT * INTO c FROM billing_private.plan_cancellations WHERE subscription_id=s.id;
 IF FOUND THEN
  IF c.operation_id<>p_operation OR c.actor_id<>p_actor OR c.reason<>trim(p_reason) THEN RAISE EXCEPTION 'COMMERCIAL_CANCEL_ALREADY_REQUESTED';END IF;
  RETURN jsonb_build_object('operationId',c.operation_id,'subscriptionId',s.id,'state',CASE WHEN c.verified_at IS NULL THEN 'requested' ELSE 'scheduled' END,'effectiveOn',c.cutoff,'requiresProviderConfirmation',c.verified_at IS NULL);
 END IF;
 SELECT cb.account_id INTO STRICT a FROM commercial_private.contract_bindings cb WHERE cb.contract_id=s.id AND cb.store_id=p_store AND cb.environment=s.provider_environment;
 IF NOT public.commercial_verify_account(s.provider_environment,a::text) OR s.provider_id IS NULL OR s.customer_ref IS NULL
 OR s.canceled_at IS NOT NULL OR s.cancel_at_period_end OR commercial_private.rights(p_store)->>'source' IS DISTINCT FROM 'paid'
 THEN RAISE EXCEPTION 'COMMERCIAL_CANCEL_UNAVAILABLE';END IF;
 cutoff_on:=s.renewal_due_on;
 IF cutoff_on IS NULL OR cutoff_on<=today OR NOT EXISTS(SELECT 1 FROM commercial_private.subscription_items si
 JOIN commercial_private.offer_definitions d ON d.code=si.offer_code AND d.kind='base'
 WHERE si.subscription_id=s.id AND commercial_private.item_paid_at(si.id,cutoff_on-1))
 THEN RAISE EXCEPTION 'COMMERCIAL_CANCEL_COVERAGE';END IF;
 INSERT INTO billing_private.plan_cancellations(subscription_id,operation_id,store_id,actor_id,environment,account_id,provider_id,customer_id,cutoff,reason)
 VALUES(s.id,p_operation,p_store,p_actor,s.provider_environment,a,s.provider_id,s.customer_ref,cutoff_on,trim(p_reason)) RETURNING * INTO c;
 UPDATE public.subscriptions SET cancel_at_period_end=true,commercial_revision=commercial_revision+1 WHERE id=s.id;
 -- Pending unfulfilled changes cannot renew a canceled plan. A late Pix is
 -- still handled by the existing fenced payment writer and reconciled.
 FOR op IN UPDATE commercial_private.operations SET state='failed',updated_at=clock_timestamp()
  WHERE contract_id=s.id AND state IN ('reserved','pending','reconciling') RETURNING id LOOP
  INSERT INTO commercial_private.audit(store_id,operation_id,event_type,details)
  VALUES(p_store,op.id,'cancellation_superseded_operation',jsonb_build_object('cancelOperationId',p_operation));
 END LOOP;
 INSERT INTO commercial_private.audit(store_id,operation_id,event_type,details)
 VALUES(p_store,p_operation,'cancellation_requested',jsonb_build_object('subscriptionId',s.id,'actor',p_actor,'effectiveOn',cutoff_on,'reason',trim(p_reason)));
 PERFORM billing_private.enqueue_recurrence(s.provider_environment,a,p_store,'cancel:'||p_operation::text);
 RETURN jsonb_build_object('operationId',p_operation,'subscriptionId',s.id,'state','requested','effectiveOn',cutoff_on,'requiresProviderConfirmation',true);
END $$;
REVOKE ALL ON FUNCTION public.commercial_request_cancellation(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_request_cancellation(uuid,uuid,uuid,text) TO service_role;

CREATE FUNCTION public.billing_complete_plan_cancellation(p_environment text,p_account uuid,p_job bigint,p_lease uuid,p_operation uuid,p_provider text,p_cutoff date)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j billing_private.jobs%ROWTYPE;c billing_private.plan_cancellations%ROWTYPE;s public.subscriptions%ROWTYPE;
BEGIN
 SELECT * INTO j FROM billing_private.jobs WHERE id=p_job AND environment=p_environment AND account_id=p_account AND kind='recurrence'
 AND state='processing' AND lease_id=p_lease AND lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN false;END IF;
 PERFORM personalized_private.lock_shop(j.store_id);
 SELECT * INTO STRICT c FROM billing_private.plan_cancellations WHERE store_id=j.store_id AND environment=p_environment AND account_id=p_account AND operation_id=p_operation FOR UPDATE;
 SELECT * INTO STRICT s FROM public.subscriptions WHERE id=c.subscription_id AND store_id=j.store_id AND kind='plan' FOR UPDATE;
 IF c.provider_id IS DISTINCT FROM p_provider OR s.provider_id IS DISTINCT FROM c.provider_id OR s.customer_ref IS DISTINCT FROM c.customer_id
 OR c.cutoff IS DISTINCT FROM p_cutoff OR NOT s.cancel_at_period_end OR j.lease_until<=clock_timestamp() THEN RETURN false;END IF;
 IF c.verified_at IS NULL THEN
  UPDATE billing_private.plan_cancellations SET verified_at=clock_timestamp(),verified_job_id=j.id WHERE subscription_id=s.id;
  INSERT INTO commercial_private.audit(store_id,operation_id,event_type,details)
  VALUES(s.store_id,c.operation_id,'cancellation_provider_verified',jsonb_build_object('sourceJobId',j.id,'effectiveOn',c.cutoff,'subscriptionId',s.id));
 END IF;
 -- No canceled_at/status mutation here: paid item coverage expires naturally at
 -- the recorded cutoff. Store, products and all paid history are preserved.
 UPDATE billing_private.jobs SET state='done',finished_at=clock_timestamp(),lease_id=NULL,lease_until=NULL,last_error_code=NULL WHERE id=j.id;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.billing_complete_plan_cancellation(text,uuid,bigint,uuid,uuid,text,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_complete_plan_cancellation(text,uuid,bigint,uuid,uuid,text,date) TO service_role;


CREATE FUNCTION public.billing_canonical_lifecycle_ready()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT to_regclass('billing_private.plan_cancellations') IS NOT NULL
 AND to_regclass('commercial_private.renewal_binding_operations') IS NOT NULL
 AND to_regprocedure('public.billing_complete_plan_cancellation(text,uuid,bigint,uuid,uuid,text,date)') IS NOT NULL
 AND has_function_privilege('service_role','public.billing_complete_plan_cancellation(text,uuid,bigint,uuid,uuid,text,date)','EXECUTE')
 AND NOT has_function_privilege('authenticated','public.billing_complete_plan_cancellation(text,uuid,bigint,uuid,uuid,text,date)','EXECUTE')
$$;
REVOKE ALL ON FUNCTION public.billing_canonical_lifecycle_ready() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_canonical_lifecycle_ready() TO service_role;

COMMIT;
