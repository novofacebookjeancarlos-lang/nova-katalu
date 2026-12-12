BEGIN;
DO $test$
DECLARE a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
 sa uuid; sb uuid; sc uuid; base uuid; oa uuid:=gen_random_uuid(); ob uuid:=gen_random_uuid(); oc uuid:=gen_random_uuid();
 account uuid:='93000000-0000-4000-8000-000000000021'; q jsonb; t jsonb; state jsonb; due date;
 today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date; claimed jsonb;
BEGIN
 IF (SELECT id FROM eva_isolated.marker)<>'synthetic-only' THEN RAISE EXCEPTION 'ISOLATION';END IF;
 -- Isolated legacy-trial fixture: public self-service is separately blocked in partner mode.
 UPDATE public.personalized_trial_campaign SET enabled=true WHERE singleton;
 UPDATE public.platform_billing_environment SET environment='sandbox' WHERE singleton;
 INSERT INTO billing_private.accounts(environment,account_id,wallet_id) VALUES('sandbox',account,'93000000-0000-4000-8000-000000000022');
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(a,'auto-trial-a@example.invalid',now()),(b,'auto-trial-b@example.invalid',now()),(c,'auto-trial-c@example.invalid',now());
 sa:=public.commercial_ensure_minimal_store(a,'auto-trial-a');sb:=public.commercial_ensure_minimal_store(b,'auto-trial-b');sc:=public.commercial_ensure_minimal_store(c,'auto-trial-c');
 IF NOT (public.commercial_trial_checkout_state(sa,a)->>'trialEligible')::boolean THEN RAISE EXCEPTION 'TRIAL_ELIGIBILITY';END IF;
 SELECT current_offer_id INTO STRICT base FROM commercial_private.offer_availability WHERE service_code='plan.catalog.base';
 q:=public.commercial_quote_bundle(sa,a,'sandbox',account::text,jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1)));
 PERFORM public.commercial_accept_bundle(sa,a,'sandbox',account::text,(q->>'quoteId')::uuid,oa,q->>'quoteHash');
 q:=public.commercial_quote_bundle(sb,b,'sandbox',account::text,jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1)));
 PERFORM public.commercial_accept_bundle(sb,b,'sandbox',account::text,(q->>'quoteId')::uuid,ob,q->>'quoteHash');
 q:=public.commercial_quote_bundle(sc,c,'sandbox',account::text,jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1)));
 PERFORM public.commercial_accept_bundle(sc,c,'sandbox',account::text,(q->>'quoteId')::uuid,oc,q->>'quoteHash');
 -- Fixture-only provider customer reference. Not a payment or subscription.
 UPDATE public.subscriptions SET customer_ref=CASE store_id WHEN sa THEN 'cus_auto_a' WHEN sb THEN 'cus_auto_b' ELSE 'cus_auto_c' END WHERE store_id IN (sa,sb,sc);
 BEGIN
  PERFORM public.commercial_start_scheduled_trial(sa,a,'sandbox',account,oa,'cus_auto_a',false);
  RAISE EXCEPTION 'NO_CONSENT_BYPASS';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN
  PERFORM public.commercial_start_scheduled_trial(sa,b,'sandbox',account,oa,'cus_auto_a',true);
  RAISE EXCEPTION 'TENANT_BYPASS';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 t:=public.commercial_start_scheduled_trial(sa,a,'sandbox',account,oa,'cus_auto_a',true);
 due:=(t->>'endsExclusive')::date;
 IF due<>today+7 OR (t->>'paid')::boolean OR NOT (public.commercial_trial_checkout_state(sa,a)->>'allowed')::boolean
 OR (public.commercial_trial_checkout_state(sa,a)->'trialBilling'->>'dueOn')::date<>due
 OR (SELECT first_due_on FROM public.subscriptions WHERE store_id=sa AND kind='plan')<>due
 OR (public.commercial_start_scheduled_trial(sa,a,'sandbox',account,oa,'cus_auto_a',true)->>'reused')::boolean IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'TRIAL_SCHEDULE_INVALID';END IF;
 PERFORM public.commercial_start_scheduled_trial(sb,b,'sandbox',account,ob,'cus_auto_b',true);
 PERFORM public.commercial_start_trial(sc,c,oc,true);
 IF NOT public.commercial_cancel_trial_billing(sb,b,ob,true) OR NOT public.commercial_cancel_trial_billing(sb,b,ob,true)
 OR NOT (public.commercial_trial_checkout_state(sb,b)->>'allowed')::boolean THEN RAISE EXCEPTION 'TRIAL_CANCEL';END IF;
 IF public.billing_claim_due_trials('sandbox',account,5)<>'[]'::jsonb THEN RAISE EXCEPTION 'EARLY_DISPATCH';END IF;
 BEGIN
  PERFORM public.billing_trial_bundle_target(sa,a,'sandbox',account,oa,true,false);
  RAISE EXCEPTION 'EARLY_PAYMENT_BYPASS';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'TRIAL_NOT_DUE' THEN RAISE;END IF;END;
 IF EXISTS(SELECT 1 FROM billing_private.bundle_provider_attempts WHERE operation_id IN (oa,ob,oc))
 OR EXISTS(SELECT 1 FROM public.billing_charges WHERE store_id IN (sa,sb,sc))
 THEN RAISE EXCEPTION 'EARLY_CHARGE';END IF;
 -- Advance only synthetic dates; no payment evidence is invented.
 UPDATE commercial_private.grants SET valid_from=today-7,valid_until_exclusive=today WHERE store_id IN (sa,sb,sc);
 claimed:=public.billing_claim_due_trials('sandbox',account,5);
 IF jsonb_array_length(claimed)<>1 OR claimed->0->>'operationId'<>oa::text
 OR public.billing_claim_due_trials('sandbox',account,5)<>'[]'::jsonb
 THEN RAISE EXCEPTION 'TRIAL_CLAIM_SCOPE %',claimed;END IF;
 BEGIN
  PERFORM public.billing_trial_bundle_target(sb,b,'sandbox',account,ob,true,true);
  RAISE EXCEPTION 'CANCELLED_TRIAL_BILLED';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN
  PERFORM public.billing_trial_bundle_target(sc,c,'sandbox',account,oc,true,true);
  RAISE EXCEPTION 'LEGACY_TRIAL_BILLED';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 t:=public.billing_trial_bundle_target(sa,a,'sandbox',account,oa,true,true);
 IF (t->>'amountCents')::int<>1490 OR (t->>'dueOn')::date<>today OR NOT (t->>'reserved')::boolean
 OR (public.commercial_trial_checkout_state(sa,a)->>'allowed')::boolean
 THEN RAISE EXCEPTION 'DUE_TRIAL_TARGET %',t;END IF;
 PERFORM public.billing_trial_bundle_target(sa,a,'sandbox',account,oa,true,true);
 IF (SELECT count(*) FROM billing_private.bundle_provider_attempts WHERE operation_id=oa)<>1
 OR EXISTS(SELECT 1 FROM public.billing_charges WHERE store_id=sa)
 THEN RAISE EXCEPTION 'TRIAL_DUPLICATE_ATTEMPT_OR_FAKE_PAYMENT';END IF;
 IF has_function_privilege('authenticated','public.billing_claim_due_trials(text,uuid,integer)','EXECUTE')
 OR has_function_privilege('anon','public.commercial_start_scheduled_trial(uuid,uuid,text,uuid,uuid,text,boolean)','EXECUTE')
 OR has_table_privilege('service_role','billing_private.trial_billing_schedules','INSERT')
 THEN RAISE EXCEPTION 'TRIAL_ACL';END IF;
 RAISE NOTICE 'PASS scheduled seven-day trial: consent, payer scope, no early charge, cancellation, legacy isolation, bounded dispatch and canonical one-attempt fence';
END $test$;
ROLLBACK;
