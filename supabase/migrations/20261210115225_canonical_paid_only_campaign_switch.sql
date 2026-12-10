-- Existing campaign is the single switch for new self-service trials. Existing grants and schedules are preserved.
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
   WHERE EXISTS(SELECT 1 FROM public.personalized_trial_campaign c WHERE c.singleton AND c.enabled)
    AND op.store_id=shop AND op.actor_id=actor AND op.operation_kind='initial'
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
 -- Serialize new grants with the existing campaign switch; already issued grants are unaffected.
 PERFORM 1 FROM public.personalized_trial_campaign WHERE singleton=true AND enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_TRIAL_DISABLED' USING errcode='42501'; END IF;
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

CREATE OR REPLACE FUNCTION public.commercial_trial_checkout_state(p_store uuid, p_actor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  EXISTS(SELECT 1 FROM public.personalized_trial_campaign c WHERE c.singleton AND c.enabled) AND (
  (state->'trialOffer' IS NOT NULL AND state->'trialOffer'<>'null'::jsonb)
  OR (state->>'reason'='not_contracted'
   AND NOT EXISTS(SELECT 1 FROM public.subscriptions s WHERE s.store_id=p_store AND s.kind='plan')
   AND NOT EXISTS(SELECT 1 FROM commercial_private.grants g WHERE g.store_id=p_store)
   AND NOT EXISTS(SELECT 1 FROM public.billing_charges c WHERE c.store_id=p_store)
   AND NOT EXISTS(SELECT 1 FROM public.personalized_trials t WHERE t.store_id=p_store)
   AND NOT EXISTS(SELECT 1 FROM commercial_private.coverage c WHERE c.store_id=p_store))));
END $function$;

UPDATE public.personalized_trial_campaign SET enabled=false WHERE singleton=true;
