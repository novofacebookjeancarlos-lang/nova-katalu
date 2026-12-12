BEGIN;
-- Canonical operation and grant remain the only price and access authority.
-- This private schedule records explicit consent and a bounded dispatch claim.
CREATE TABLE billing_private.trial_billing_schedules (
 operation_id uuid PRIMARY KEY REFERENCES commercial_private.operations(id) ON DELETE RESTRICT,
 grant_id uuid NOT NULL UNIQUE REFERENCES commercial_private.grants(id) ON DELETE RESTRICT,
 consented_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 cancelled_at timestamptz,
 last_attempt_at timestamptz
);
ALTER TABLE billing_private.trial_billing_schedules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON billing_private.trial_billing_schedules FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.commercial_trial_checkout_state(p_store uuid,p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE state jsonb; schedule jsonb;
BEGIN
 state:=public.commercial_access_snapshot(p_store,p_actor);
 SELECT jsonb_build_object('operationId',o.id,'dueOn',g.valid_until_exclusive,
   'monthlyCents',q.bundle_monthly_cents,'cancelled',t.cancelled_at IS NOT NULL,
   'canCancel',t.cancelled_at IS NULL AND o.state='reserved'
      AND g.revoked_at IS NULL AND g.valid_until_exclusive>(now() AT TIME ZONE 'America/Sao_Paulo')::date
      AND NOT EXISTS(SELECT 1 FROM billing_private.bundle_provider_attempts a WHERE a.operation_id=o.id))
 INTO schedule
 FROM billing_private.trial_billing_schedules t
 JOIN commercial_private.operations o ON o.id=t.operation_id
 JOIN commercial_private.grants g ON g.id=t.grant_id AND g.store_id=o.store_id AND g.subscription_id=o.contract_id AND g.quote_id=o.quote_id
 JOIN commercial_private.quotes q ON q.id=o.quote_id
 WHERE o.store_id=p_store AND o.actor_id=p_actor AND o.state IN ('reserved','pending','reconciling')
 ORDER BY t.consented_at DESC LIMIT 1;
 RETURN state||jsonb_build_object('trialBilling',schedule,'trialEligible',
  (state->'trialOffer' IS NOT NULL AND state->'trialOffer'<>'null'::jsonb)
  OR (state->>'reason'='not_contracted'
   AND NOT EXISTS(SELECT 1 FROM public.subscriptions s WHERE s.store_id=p_store AND s.kind='plan')
   AND NOT EXISTS(SELECT 1 FROM commercial_private.grants g WHERE g.store_id=p_store)
   AND NOT EXISTS(SELECT 1 FROM public.billing_charges c WHERE c.store_id=p_store)
   AND NOT EXISTS(SELECT 1 FROM public.personalized_trials t WHERE t.store_id=p_store)
   AND NOT EXISTS(SELECT 1 FROM commercial_private.coverage c WHERE c.store_id=p_store)));
END $$;

CREATE FUNCTION public.commercial_start_scheduled_trial(p_store uuid,p_actor uuid,p_environment text,p_account uuid,p_operation uuid,p_customer text,p_consent boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o commercial_private.operations%ROWTYPE; s public.subscriptions%ROWTYPE;
 t billing_private.trial_billing_schedules%ROWTYPE; trial jsonb; due date;
BEGIN
 IF p_consent IS DISTINCT FROM true OR NOT commercial_private.owner_verified(p_store,p_actor)
 OR NOT public.commercial_verify_account(p_environment,p_account::text)
 OR p_customer IS NULL OR p_customer !~ '^cus_[a-zA-Z0-9_]+$'
 THEN RAISE EXCEPTION 'TRIAL_SCHEDULE_DENIED' USING errcode='42501';END IF;
 PERFORM personalized_private.lock_shop(p_store);
 SELECT * INTO STRICT o FROM commercial_private.operations
 WHERE id=p_operation AND store_id=p_store AND actor_id=p_actor AND operation_kind='initial'
 AND environment=p_environment AND account_id=p_account::text FOR UPDATE;
 SELECT * INTO STRICT s FROM public.subscriptions
 WHERE id=o.contract_id AND store_id=p_store AND kind='plan' AND provider_environment=p_environment FOR UPDATE;
 SELECT * INTO t FROM billing_private.trial_billing_schedules WHERE operation_id=o.id;
 IF FOUND THEN
  IF s.customer_ref IS DISTINCT FROM p_customer THEN RAISE EXCEPTION 'TRIAL_CUSTOMER_MISMATCH';END IF;
  RETURN public.commercial_start_trial(p_store,p_actor,p_operation,true);
 END IF;
 IF s.customer_ref IS DISTINCT FROM p_customer OR s.provider_id IS NOT NULL
 OR s.creating_since IS NOT NULL OR s.canceled_at IS NOT NULL OR s.cancel_at_period_end
 OR (p_environment='production' AND NOT billing_private.production_sales_allowed(p_account))
 OR EXISTS(SELECT 1 FROM commercial_private.grants g WHERE g.store_id=p_store)
 THEN RAISE EXCEPTION 'TRIAL_SCHEDULE_UNAVAILABLE' USING errcode='42501';END IF;
 trial:=public.commercial_start_trial(p_store,p_actor,p_operation,true);
 due:=(trial->>'endsExclusive')::date;
 INSERT INTO billing_private.trial_billing_schedules(operation_id,grant_id)
 VALUES(o.id,(trial->>'trialId')::uuid);
 UPDATE commercial_private.operations SET scheduled_for=due,
 valid_until=((due+3)::timestamp AT TIME ZONE 'America/Sao_Paulo'),updated_at=clock_timestamp()
 WHERE id=o.id;
 UPDATE public.subscriptions SET first_due_on=due WHERE id=s.id;
 INSERT INTO commercial_private.audit(store_id,operation_id,event_type,details)
 VALUES(p_store,o.id,'trial_billing_consented',jsonb_build_object('dueOn',due,'monthlyCents',s.monthly_cents,'actor',p_actor,'automaticPixInvoice',true));
 RETURN trial;
END $$;

CREATE FUNCTION public.commercial_cancel_trial_billing(p_store uuid,p_actor uuid,p_operation uuid,p_consent boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t billing_private.trial_billing_schedules%ROWTYPE; o commercial_private.operations%ROWTYPE; g commercial_private.grants%ROWTYPE;
BEGIN
 IF p_consent IS DISTINCT FROM true OR NOT commercial_private.owner_verified(p_store,p_actor)
 THEN RAISE EXCEPTION 'TRIAL_CANCEL_DENIED' USING errcode='42501';END IF;
 PERFORM personalized_private.lock_shop(p_store);
 SELECT * INTO STRICT o FROM commercial_private.operations WHERE id=p_operation AND store_id=p_store AND actor_id=p_actor FOR UPDATE;
 SELECT * INTO STRICT t FROM billing_private.trial_billing_schedules WHERE operation_id=o.id FOR UPDATE;
 IF t.cancelled_at IS NOT NULL THEN RETURN true;END IF;
 SELECT * INTO STRICT g FROM commercial_private.grants WHERE id=t.grant_id AND store_id=p_store AND subscription_id=o.contract_id AND quote_id=o.quote_id;
 IF o.state<>'reserved' OR g.valid_until_exclusive<=(now() AT TIME ZONE 'America/Sao_Paulo')::date
 OR EXISTS(SELECT 1 FROM billing_private.bundle_provider_attempts WHERE operation_id=o.id)
 THEN RAISE EXCEPTION 'TRIAL_CANCEL_TOO_LATE';END IF;
 UPDATE billing_private.trial_billing_schedules SET cancelled_at=clock_timestamp() WHERE operation_id=o.id;
 INSERT INTO commercial_private.audit(store_id,operation_id,event_type,details)
 VALUES(p_store,o.id,'trial_billing_cancelled',jsonb_build_object('actor',p_actor,'accessUntilExclusive',g.valid_until_exclusive));
 RETURN true;
END $$;

-- Claim only schedules explicitly authorized by their owner; no CPF, email,
-- provider credentials, paid status or customer identity are returned.
CREATE FUNCTION public.billing_claim_due_trials(p_environment text,p_account uuid,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF NOT public.commercial_verify_account(p_environment,p_account::text)
 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 10 THEN RAISE EXCEPTION 'TRIAL_DISPATCH_SCOPE' USING errcode='42501';END IF;
 IF (p_environment='production' AND NOT billing_private.production_sales_allowed(p_account))
 OR EXISTS(SELECT 1 FROM billing_private.provider_cooldown c WHERE c.environment=p_environment AND c.account_id=p_account AND c.retry_at>clock_timestamp())
 THEN RETURN '[]'::jsonb;END IF;
 WITH eligible AS (
  SELECT t.operation_id FROM billing_private.trial_billing_schedules t
  JOIN commercial_private.operations o ON o.id=t.operation_id
  JOIN commercial_private.grants g ON g.id=t.grant_id AND g.store_id=o.store_id AND g.subscription_id=o.contract_id AND g.quote_id=o.quote_id
  JOIN public.subscriptions s ON s.id=o.contract_id AND s.store_id=o.store_id AND s.kind='plan' AND s.provider_environment=o.environment
  WHERE t.cancelled_at IS NULL AND g.kind='trial' AND g.revoked_at IS NULL
  AND g.valid_until_exclusive<=(now() AT TIME ZONE 'America/Sao_Paulo')::date
  AND o.operation_kind='initial' AND o.environment=p_environment AND o.account_id=p_account::text
  AND o.state IN ('reserved','pending','reconciling')
  AND s.customer_ref ~ '^cus_[a-zA-Z0-9_]+$' AND s.canceled_at IS NULL AND NOT s.cancel_at_period_end AND s.status<>'canceled'
  AND commercial_private.owner_verified(o.store_id,o.actor_id)
  AND NOT EXISTS(SELECT 1 FROM commercial_private.operation_payment_bindings b WHERE b.operation_id=o.id)
  AND (t.last_attempt_at IS NULL OR t.last_attempt_at<=clock_timestamp()-interval '5 minutes')
  ORDER BY t.last_attempt_at NULLS FIRST,g.valid_until_exclusive,t.operation_id
  LIMIT p_limit FOR UPDATE OF t SKIP LOCKED
 ), claimed AS (
  UPDATE billing_private.trial_billing_schedules t SET last_attempt_at=clock_timestamp()
  FROM eligible e WHERE t.operation_id=e.operation_id RETURNING t.operation_id
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('operationId',o.id,'storeId',o.store_id,'actorId',o.actor_id)),'[]'::jsonb)
 INTO result FROM claimed c JOIN commercial_private.operations o ON o.id=c.operation_id;
 RETURN result;
END $$;

-- Both browser payments and the cron use this wrapper; underlying canonical
-- target remains responsible for the account, quote, amount and provider fence.
CREATE FUNCTION public.billing_trial_bundle_target(p_store uuid,p_actor uuid,p_environment text,p_account uuid,p_operation uuid,p_allocate boolean,p_automatic boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o commercial_private.operations%ROWTYPE; t billing_private.trial_billing_schedules%ROWTYPE; g commercial_private.grants%ROWTYPE;
BEGIN
 IF p_allocate IS NULL OR p_automatic IS NULL OR NOT commercial_private.owner_verified(p_store,p_actor)
 OR NOT public.commercial_verify_account(p_environment,p_account::text)
 THEN RAISE EXCEPTION 'TRIAL_TARGET_SCOPE' USING errcode='42501';END IF;
 PERFORM personalized_private.lock_shop(p_store);
 SELECT * INTO STRICT o FROM commercial_private.operations WHERE id=p_operation AND store_id=p_store AND actor_id=p_actor
 AND environment=p_environment AND account_id=p_account::text FOR UPDATE;
 SELECT * INTO t FROM billing_private.trial_billing_schedules WHERE operation_id=o.id FOR UPDATE;
 IF FOUND THEN
  SELECT * INTO STRICT g FROM commercial_private.grants WHERE id=t.grant_id AND store_id=p_store AND subscription_id=o.contract_id AND quote_id=o.quote_id AND kind='trial';
  IF (p_allocate OR p_automatic) AND (g.revoked_at IS NOT NULL OR g.valid_until_exclusive>(now() AT TIME ZONE 'America/Sao_Paulo')::date)
   THEN RAISE EXCEPTION 'TRIAL_NOT_DUE';END IF;
  IF p_automatic AND (t.cancelled_at IS NOT NULL OR t.last_attempt_at IS NULL
    OR t.last_attempt_at<clock_timestamp()-interval '10 minutes'
    OR (p_environment='production' AND NOT billing_private.production_sales_allowed(p_account)))
   THEN RAISE EXCEPTION 'TRIAL_AUTO_BILLING_NOT_AUTHORIZED' USING errcode='42501';END IF;
 ELSIF p_automatic THEN RAISE EXCEPTION 'TRIAL_AUTO_BILLING_NOT_AUTHORIZED' USING errcode='42501';
 END IF;
 RETURN public.billing_bundle_target(p_store,p_actor,p_environment,p_account,p_operation,p_allocate);
END $$;

REVOKE ALL ON FUNCTION public.commercial_trial_checkout_state(uuid,uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.commercial_start_scheduled_trial(uuid,uuid,text,uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.commercial_cancel_trial_billing(uuid,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.billing_claim_due_trials(text,uuid,integer) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.billing_trial_bundle_target(uuid,uuid,text,uuid,uuid,boolean,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_trial_checkout_state(uuid,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.commercial_start_scheduled_trial(uuid,uuid,text,uuid,uuid,text,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.commercial_cancel_trial_billing(uuid,uuid,uuid,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.billing_claim_due_trials(text,uuid,integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.billing_trial_bundle_target(uuid,uuid,text,uuid,uuid,boolean,boolean) TO service_role;
COMMIT;
