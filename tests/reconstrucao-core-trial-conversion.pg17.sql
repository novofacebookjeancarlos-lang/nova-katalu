BEGIN;
-- Disposable PG17 only. Never makes an Asaas request.
DO $trial$
DECLARE actor uuid:=gen_random_uuid(); other_actor uuid:=gen_random_uuid();
 shop uuid; other_shop uuid; base uuid; op uuid:=gen_random_uuid(); sub uuid;
 account uuid:='93000000-0000-4000-8000-000000000001';
 q jsonb; t jsonb; trial jsonb; state jsonb; payment jsonb; lease jsonb;
 today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 IF (SELECT id FROM eva_isolated.marker) IS DISTINCT FROM 'synthetic-only'
 THEN RAISE EXCEPTION 'ISOLATED_DATABASE_REQUIRED';END IF;
 -- Isolated legacy-trial fixture: public self-service is separately blocked in partner mode.
 UPDATE public.personalized_trial_campaign SET enabled=true WHERE singleton;
 UPDATE public.platform_billing_environment SET environment='sandbox' WHERE singleton;
 INSERT INTO billing_private.accounts(environment,account_id,wallet_id)
 VALUES('sandbox',account,'93000000-0000-4000-8000-000000000002');
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
  (actor,'core-trial@example.invalid',now()),(other_actor,'core-trial-other@example.invalid',now());
 shop:=public.commercial_ensure_minimal_store(actor,'core-trial-fixture');
 other_shop:=public.commercial_ensure_minimal_store(other_actor,'core-trial-other');
 SELECT current_offer_id INTO STRICT base FROM commercial_private.offer_availability WHERE service_code='plan.catalog.base';
 q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,
  jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1)));
 t:=public.commercial_accept_bundle(shop,actor,'sandbox',account::text,(q->>'quoteId')::uuid,op,q->>'quoteHash');
 sub:=(t->>'subscriptionId')::uuid;
 state:=public.commercial_access_snapshot(shop,actor);
 IF state->'trialOffer'->>'operationId' IS DISTINCT FROM op::text
  OR (state->'trialOffer'->>'days')::int IS DISTINCT FROM 7
  OR (state->>'allowed')::boolean IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'CORE_TRIAL_OFFER_INVALID %',state; END IF;
 BEGIN
  PERFORM public.commercial_start_trial(shop,actor,op,false);
  RAISE EXCEPTION 'CORE_TRIAL_CONSENT_BYPASS';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN
  PERFORM public.commercial_start_trial(shop,other_actor,op,true);
  RAISE EXCEPTION 'CORE_TRIAL_TENANT_BYPASS';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 trial:=public.commercial_start_trial(shop,actor,op,true);
 IF (trial->>'endsExclusive')::date IS DISTINCT FROM today+7 OR (trial->>'paid')::boolean IS DISTINCT FROM false
  OR (public.commercial_start_trial(shop,actor,op,true)->>'reused')::boolean IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'CORE_TRIAL_TERMS_INVALID';END IF;
 state:=public.commercial_access_snapshot(shop,actor);
 IF state->>'source' IS DISTINCT FROM 'trial' OR (state->>'allowed')::boolean IS DISTINCT FROM true
  OR (state->'limits'->>'products')::int IS DISTINCT FROM 1000
  OR (state->'limits'->>'photos_per_product')::int IS DISTINCT FROM 6
  OR NOT (state->'services' ? 'custom_domain') OR state->'trialOffer' IS DISTINCT FROM 'null'::jsonb
  OR EXISTS(SELECT 1 FROM billing_private.bundle_provider_attempts WHERE operation_id=op)
  OR EXISTS(SELECT 1 FROM commercial_private.coverage WHERE store_id=shop)
  OR EXISTS(SELECT 1 FROM public.billing_charges WHERE store_id=shop)
 THEN RAISE EXCEPTION 'CORE_TRIAL_NOT_FREE_OR_RIGHTS_INVALID %',state;END IF;
 IF NOT public.upgrade_entitlement_allowed(shop,'domain') THEN RAISE EXCEPTION 'TRIAL_DOMAIN_DENIED';END IF;
 PERFORM public.reserve_custom_domain(shop,'www.core-trial.example.net');
 UPDATE public.stores SET published='{}'::jsonb WHERE id=shop;
 UPDATE public.store_custom_domains SET cloudflare_id='trial_fixture',hostname_status='active',ssl_status='active',dns_ready=true,dns_checked_at=now() WHERE store_id=shop;
 IF (public.custom_domain_route_snapshot(shop)->>'active')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'TRIAL_DOMAIN_NOT_ACTIVE';END IF;
 -- Simulate passage of time only in this disposable database. No coverage or
 -- provider proof is fabricated. Old quote/acceptance is no longer timely.
 UPDATE commercial_private.grants SET valid_from=today-8,valid_until_exclusive=today-1
  WHERE id=(trial->>'trialId')::uuid;
 UPDATE commercial_private.operations SET scheduled_for=today-8,valid_until=now()-interval '5 days' WHERE id=op;
 state:=public.commercial_access_snapshot(shop,actor);
 IF (state->>'allowed')::boolean IS DISTINCT FROM false OR state->'trialOffer' IS DISTINCT FROM 'null'::jsonb
 THEN RAISE EXCEPTION 'CORE_EXPIRED_TRIAL_STILL_ALLOWED';END IF;
 IF public.upgrade_entitlement_allowed(shop,'domain') OR (public.custom_domain_route_snapshot(shop)->>'active')::boolean IS DISTINCT FROM false THEN RAISE EXCEPTION 'EXPIRED_TRIAL_DOMAIN_STILL_ACTIVE';END IF;
 t:=public.commercial_start_trial(shop,actor,op,true);
 IF (t->>'endsExclusive')::date IS DISTINCT FROM today-1 OR (t->>'reused')::boolean IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'CORE_EXPIRED_TRIAL_RESTARTED';END IF;
 t:=public.billing_bundle_target(shop,actor,'sandbox',account,op,false);
 IF (t->>'reserved')::boolean IS DISTINCT FROM false OR (t->>'dueOn')::date IS DISTINCT FROM today-8
 THEN RAISE EXCEPTION 'CORE_TRIAL_READ_CREATED_PAYMENT';END IF;
 t:=public.billing_bundle_target(shop,actor,'sandbox',account,op,true);
 IF (t->>'reserved')::boolean IS DISTINCT FROM true OR (t->>'dueOn')::date IS DISTINCT FROM today
  OR (t->>'amountCents')::int IS DISTINCT FROM 1490 OR (t->>'validUntil')::timestamptz<=now()
  OR (SELECT count(*) FROM billing_private.bundle_provider_attempts WHERE operation_id=op)<>1
 THEN RAISE EXCEPTION 'CORE_TRIAL_CONVERSION_INVALID %',t;END IF;
 IF (public.billing_bundle_target(shop,actor,'sandbox',account,op,true)->>'dueOn')::date IS DISTINCT FROM today
  OR (SELECT count(*) FROM public.subscriptions WHERE store_id=shop)<>1
  OR (SELECT count(*) FROM billing_private.bundle_provider_attempts WHERE operation_id=op)<>1
 THEN RAISE EXCEPTION 'CORE_TRIAL_CONVERSION_REPLAY';END IF;
 IF (commercial_private.rights(shop)->>'allowed')::boolean IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'CORE_TRIAL_CONVERSION_GRANTED_WITHOUT_PAYMENT';END IF;
 UPDATE public.subscriptions SET provider_id='sub_core_trial',customer_ref='cus_core_trial' WHERE id=sub;
 payment:=jsonb_build_object('paymentId','pay_core_trial','customer','cus_core_trial',
  'subscription','sub_core_trial','currency','BRL','method','PIX','amountCents',1490,
  'originalAmountCents',1490,'refundDoneCents',0,'refundItems','[]'::jsonb,
  'observedAt',clock_timestamp(),'status','RECEIVED','dueDate',today);
 PERFORM public.billing_admit_asaas('sandbox',account,'evt_core_trial','PAYMENT_RECEIVED','pay_core_trial');
 lease:=public.billing_claim_job('sandbox',account,'payment');
 IF public.billing_apply_fenced_payment('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,payment)<>'applied'
 THEN RAISE EXCEPTION 'CORE_TRIAL_PAID_CONVERSION_FAILED';END IF;
 state:=commercial_private.rights(shop);
 IF state->>'source' IS DISTINCT FROM 'paid' OR NOT (state->'services' ? 'custom_domain')
  OR (state->'limits'->>'products')::int IS DISTINCT FROM 1000
  OR (commercial_private.rights(other_shop)->>'allowed')::boolean IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'CORE_TRIAL_PAID_RIGHTS_INVALID %',state;END IF;
 RAISE NOTICE 'PASS trial consent, one grant, no charge, expiration, explicit conversion, replay, verified payment and tenant isolation';
END $trial$;
ROLLBACK;
