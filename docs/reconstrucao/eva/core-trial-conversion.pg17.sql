-- Candidate only. Existing trial and billing reservation lifecycle, no new writer.
-- No money is charged by starting the trial, and no provider request is scheduled.
-- Existing grants keep their original dates. Seven days applies to new trials.
BEGIN;
DO $baseline$
BEGIN
 IF md5(pg_get_functiondef('public.billing_bundle_target(uuid,uuid,text,uuid,uuid,boolean)'::regprocedure)) <> 'e430a6f1e37261e19242e500a3bf706b' THEN RAISE EXCEPTION 'CORE_TRIAL_BASELINE_CHANGED: billing_bundle_target';END IF;
 IF md5(pg_get_functiondef('public.commercial_access_snapshot(uuid,uuid)'::regprocedure)) <> '0325b0206ebd058ef3214627f20d4ec8' THEN RAISE EXCEPTION 'CORE_TRIAL_BASELINE_CHANGED: commercial_access_snapshot';END IF;
 IF md5(pg_get_functiondef('public.commercial_start_trial(uuid,uuid,uuid,boolean)'::regprocedure)) <> 'c0646e6f5459ec185ed53e8e1e945d43' THEN RAISE EXCEPTION 'CORE_TRIAL_BASELINE_CHANGED: commercial_start_trial';END IF;
END $baseline$;

CREATE OR REPLACE FUNCTION public.commercial_start_trial(p_store uuid, p_actor uuid, p_operation uuid, p_consent boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE o commercial_private.operations%ROWTYPE;
 q commercial_private.quotes%ROWTYPE;
 trial_row commercial_private.grants%ROWTYPE;
 today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 IF p_consent IS DISTINCT FROM true OR p_operation IS NULL OR
  NOT commercial_private.owner_verified(p_store,p_actor)
 THEN RAISE EXCEPTION 'COMMERCIAL_TRIAL_NOT_ELIGIBLE' USING errcode='42501';END IF;
 PERFORM personalized_private.lock_shop(p_store);
 SELECT * INTO o FROM commercial_private.operations
 WHERE id=p_operation AND store_id=p_store AND actor_id=p_actor
  AND operation_kind='initial' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_TRIAL_INITIAL_ONLY';END IF;
 SELECT * INTO q FROM commercial_private.quotes WHERE id=o.quote_id
  AND store_id=p_store AND actor_id=p_actor AND change_kind='initial';
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_TRIAL_QUOTE_INVALID';END IF;
 -- The launch courtesy covers one base only. Never turn an initial basket
 -- containing paid expansions/addons into a free entitlement.
 IF (SELECT count(*) FROM commercial_private.quote_items qi
     JOIN commercial_private.offer_definitions d ON d.code=qi.offer_code
     WHERE qi.quote_id=q.id AND d.kind='base' AND qi.quantity=1)<>1
    OR EXISTS(SELECT 1 FROM commercial_private.quote_items qi
     JOIN commercial_private.offer_definitions d ON d.code=qi.offer_code
     WHERE qi.quote_id=q.id AND d.kind<>'base')
 THEN RAISE EXCEPTION 'COMMERCIAL_TRIAL_BASE_ONLY' USING errcode='42501';END IF;
 SELECT * INTO trial_row FROM commercial_private.grants
 WHERE store_id=p_store AND subscription_id=o.contract_id
  AND quote_id=q.id AND kind='trial' AND revoked_at IS NULL;
 IF FOUND THEN
  RETURN jsonb_build_object('trialId',trial_row.id,'startsOn',trial_row.valid_from,
   'endsExclusive',trial_row.valid_until_exclusive,'reused',true,'paid',false);
 END IF;
 IF q.service_code NOT IN ('plan.catalog.base','plan.storefront.base')
  OR EXISTS(SELECT 1 FROM billing_private.bundle_provider_attempts WHERE operation_id=o.id)
  OR EXISTS(SELECT 1 FROM commercial_private.operation_payment_bindings WHERE operation_id=o.id)
  OR o.state<>'reserved' OR q.expires_on<today
  OR EXISTS(SELECT 1 FROM commercial_private.grants WHERE store_id=p_store)
  OR EXISTS(SELECT 1 FROM public.billing_charges WHERE store_id=p_store)
  OR EXISTS(SELECT 1 FROM public.personalized_trials WHERE store_id=p_store)
  OR EXISTS(SELECT 1 FROM commercial_private.coverage WHERE store_id=p_store)
 THEN RAISE EXCEPTION 'COMMERCIAL_TRIAL_NOT_ELIGIBLE' USING errcode='42501';END IF;
 INSERT INTO commercial_private.grants(
  subscription_id,store_id,quote_id,kind,valid_from,valid_until_exclusive,
  granted_by,audit_reference)
 VALUES(o.contract_id,p_store,q.id,'trial',today,today+7,p_actor,
  'self-serve-7-days:merchant-consent:'||p_operation::text)
 RETURNING * INTO trial_row;
 INSERT INTO commercial_private.audit(store_id,operation_id,event_type,details)
 VALUES(p_store,o.id,'trial_self_service',
  jsonb_build_object('grantId',trial_row.id,'startsOn',today,
   'endsExclusive',today+7,'actor',p_actor,'noPayment',true));
 RETURN jsonb_build_object('trialId',trial_row.id,'startsOn',trial_row.valid_from,
   'endsExclusive',trial_row.valid_until_exclusive,'reused',false,'paid',false);
END $function$;

CREATE OR REPLACE FUNCTION public.billing_bundle_target(p_store uuid, p_actor uuid, p_environment text, p_account uuid, p_operation uuid, p_allocate boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE op commercial_private.operations%ROWTYPE; q commercial_private.quotes%ROWTYPE;
 f commercial_private.financial_quotes%ROWTYPE; s public.subscriptions%ROWTYPE; a billing_private.bundle_provider_attempts%ROWTYPE;
 b commercial_private.operation_payment_bindings%ROWTYPE; kind_value text; due date; amount integer;
BEGIN
 IF p_allocate IS NULL OR NOT commercial_private.owner_verified(p_store,p_actor)
 OR NOT public.commercial_verify_account(p_environment,p_account::text)
 THEN RAISE EXCEPTION 'BILLING_BUNDLE_SCOPE' USING ERRCODE='42501';END IF;
 PERFORM personalized_private.lock_shop(p_store);
 SELECT * INTO STRICT op FROM commercial_private.operations WHERE id=p_operation AND store_id=p_store AND actor_id=p_actor
 AND environment=p_environment AND account_id=p_account::text FOR UPDATE;
 SELECT * INTO STRICT q FROM commercial_private.quotes WHERE id=op.quote_id AND store_id=p_store AND actor_id=p_actor
 AND environment=p_environment AND account_id=p_account::text;
 SELECT * INTO STRICT s FROM public.subscriptions WHERE id=op.contract_id AND store_id=p_store AND kind='plan'
 AND provider_environment=p_environment FOR UPDATE;
 IF op.state='failed' OR s.canceled_at IS NOT NULL OR s.cancel_at_period_end THEN RAISE EXCEPTION 'BILLING_BUNDLE_UNAVAILABLE';END IF;
 IF op.operation_kind='initial' THEN kind_value:='initial';amount:=q.bundle_monthly_cents;due:=op.scheduled_for;
  IF s.monthly_cents<>amount AND op.state<>'confirmed' THEN RAISE EXCEPTION 'BILLING_BUNDLE_AMOUNT';END IF;
 ELSE
  SELECT * INTO STRICT f FROM commercial_private.financial_quotes WHERE quote_id=q.id AND subscription_id=s.id AND store_id=p_store
   AND environment=p_environment AND account_id=p_account::text AND contract_revision=op.quoted_revision;
  kind_value:=CASE WHEN f.mode='pix_proportional' THEN 'proportional' ELSE 'scheduled' END;
  amount:=f.charge_cents;due:=f.activation_on;
  IF s.provider_id IS NULL OR s.customer_ref IS NULL THEN RAISE EXCEPTION 'BILLING_BUNDLE_PROVIDER';END IF;
 END IF;
 SELECT * INTO a FROM billing_private.bundle_provider_attempts WHERE operation_id=op.id;
 IF p_allocate AND a.operation_id IS NULL AND op.state='reserved' AND kind_value<>'scheduled' THEN
  -- On an explicit first payment after a genuine trial, establish today's
  -- due date and a fresh operational payment window, without changing the
  -- accepted quote, monthly price, coverage or provider identity.
  IF kind_value='initial' AND EXISTS(
   SELECT 1 FROM commercial_private.grants g
   WHERE g.store_id=p_store AND g.subscription_id=s.id AND g.quote_id=q.id
    AND g.kind='trial' AND g.revoked_at IS NULL AND g.valid_from<=(now() AT TIME ZONE 'America/Sao_Paulo')::date
  ) AND NOT EXISTS(SELECT 1 FROM commercial_private.operation_payment_bindings x WHERE x.operation_id=op.id)
  THEN
   due:=(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date;
   UPDATE commercial_private.operations SET scheduled_for=due,
    valid_until=((due+3)::timestamp AT TIME ZONE 'America/Sao_Paulo'),updated_at=clock_timestamp()
   WHERE id=op.id RETURNING * INTO op;
   INSERT INTO commercial_private.audit(store_id,operation_id,event_type,details)
   VALUES(p_store,op.id,'trial_payment_requested',
    jsonb_build_object('quoteId',q.id,'dueOn',due,'amountCents',amount,'actor',p_actor));
  END IF;
  IF op.valid_until<=clock_timestamp() OR due IS NULL OR amount<500 THEN RAISE EXCEPTION 'BILLING_BUNDLE_EXPIRED';END IF;
  IF p_environment='production' AND NOT billing_private.production_sales_allowed(p_account) AND
    (kind_value<>'initial' OR NOT billing_private.controlled_initial_sale(
      p_store,p_actor,p_account,p_operation,q.id,false))
  THEN RAISE EXCEPTION 'BILLING_BUNDLE_CREATION_DISABLED';END IF;
  IF kind_value='initial' THEN
   IF s.provider_id IS NOT NULL OR s.creating_since IS NOT NULL OR s.paid_until IS NOT NULL
   THEN RAISE EXCEPTION 'BILLING_INITIAL_ALREADY_STARTED';END IF;
   UPDATE public.subscriptions SET first_due_on=due WHERE id=s.id RETURNING * INTO s;
  END IF;
  INSERT INTO billing_private.bundle_provider_attempts(operation_id,subscription_id,kind,due_on)
   VALUES(op.id,s.id,kind_value,due) RETURNING * INTO a;
  UPDATE commercial_private.operations SET state='pending',updated_at=clock_timestamp() WHERE id=op.id RETURNING * INTO op;
 END IF;
 SELECT * INTO b FROM commercial_private.operation_payment_bindings WHERE operation_id=op.id;
 RETURN jsonb_build_object('operationId',op.id,'quoteId',q.id,'subscriptionId',s.id,'storeId',s.store_id,
  'environment',op.environment,'accountId',op.account_id,'state',op.state,'kind',kind_value,
  'amountCents',amount,'monthlyCents',q.bundle_monthly_cents,'dueOn',due,'renewalOn',f.renewal_on,
  'validUntil',op.valid_until,'reference',op.external_reference,'reserved',a.operation_id IS NOT NULL,
  'attemptedAt',a.attempted_at,'paymentId',b.provider_payment_id,'contract',to_jsonb(s));
END $function$;

CREATE OR REPLACE FUNCTION public.commercial_access_snapshot(shop uuid, actor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 IF NOT commercial_private.owner_verified(shop,actor)
 THEN RAISE EXCEPTION 'COMMERCIAL_ACCESS_SCOPE' USING errcode='42501';END IF;
 result:=commercial_private.rights(shop);
 RETURN result||jsonb_build_object(
  'projectedItems',commercial_private.projected_items(shop),
  -- Read-only UI hint, not an authorization grant. commercial_start_trial
  -- independently verifies ownership, scope, consent and eligibility under lock.
  'trialOffer',(
   SELECT jsonb_build_object('operationId',op.id,'days',7)
   FROM commercial_private.operations op
   JOIN commercial_private.quotes q ON q.id=op.quote_id AND q.store_id=op.store_id AND q.actor_id=op.actor_id
   WHERE op.store_id=shop AND op.actor_id=actor AND op.operation_kind='initial'
    AND op.state='reserved' AND q.change_kind='initial'
    AND q.expires_on>=(now() AT TIME ZONE 'America/Sao_Paulo')::date
    AND q.service_code IN ('plan.catalog.base','plan.storefront.base')
    AND (SELECT count(*) FROM commercial_private.quote_items qi WHERE qi.quote_id=q.id)=1
    AND EXISTS(SELECT 1 FROM commercial_private.quote_items qi WHERE qi.quote_id=q.id AND qi.kind='base' AND qi.quantity=1)
    AND NOT EXISTS(SELECT 1 FROM commercial_private.grants g WHERE g.store_id=shop)
    AND NOT EXISTS(SELECT 1 FROM public.billing_charges c WHERE c.store_id=shop)
    AND NOT EXISTS(SELECT 1 FROM public.personalized_trials t WHERE t.store_id=shop)
    AND NOT EXISTS(SELECT 1 FROM commercial_private.coverage c WHERE c.store_id=shop)
    AND NOT EXISTS(SELECT 1 FROM billing_private.bundle_provider_attempts a WHERE a.operation_id=op.id)
    AND NOT EXISTS(SELECT 1 FROM commercial_private.operation_payment_bindings b WHERE b.operation_id=op.id)
   ORDER BY op.created_at LIMIT 1),
  'pendingOperations',(
   SELECT coalesce(jsonb_agg(jsonb_build_object(
     'operationId',op.id,'quoteId',op.quote_id,'kind',op.operation_kind,
     'state',op.state,'scheduledFor',op.scheduled_for,
     'validUntil',op.valid_until,'quotedRevision',op.quoted_revision)
    ORDER BY op.created_at),'[]'::jsonb)
   FROM commercial_private.operations op
   WHERE op.store_id=shop AND op.state IN ('reserved','pending','reconciling')));
END $function$;

REVOKE ALL ON FUNCTION public.commercial_start_trial(uuid,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_start_trial(uuid,uuid,uuid,boolean) TO service_role;
REVOKE ALL ON FUNCTION public.billing_bundle_target(uuid,uuid,text,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_bundle_target(uuid,uuid,text,uuid,uuid,boolean) TO service_role;
REVOKE ALL ON FUNCTION public.commercial_access_snapshot(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_access_snapshot(uuid,uuid) TO service_role;
COMMIT;
