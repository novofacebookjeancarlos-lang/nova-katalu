BEGIN;
DO $test$
DECLARE actor uuid:=gen_random_uuid(); shop uuid; base uuid; op uuid:=gen_random_uuid();
 account uuid:='93000000-0000-4000-8000-000000000041'; q jsonb; state jsonb;
BEGIN
 IF (SELECT id FROM eva_isolated.marker) IS DISTINCT FROM 'synthetic-only' THEN RAISE EXCEPTION 'ISOLATED_DATABASE_REQUIRED';END IF;
 -- Isolated legacy-trial fixture: public self-service is separately blocked in partner mode.
 UPDATE public.personalized_trial_campaign SET enabled=true WHERE singleton;
 UPDATE public.platform_billing_environment SET environment='sandbox' WHERE singleton;
 INSERT INTO billing_private.accounts(environment,account_id,wallet_id) VALUES('sandbox',account,'93000000-0000-4000-8000-000000000042');
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(actor,'mode-projection@example.invalid',now());
 shop:=public.commercial_ensure_minimal_store(actor,'mode-projection-fixture');
 IF (SELECT sales_mode FROM public.stores WHERE id=shop)<>'catalog' THEN RAISE EXCEPTION 'INVALID_FIXTURE_DEFAULT';END IF;
 SELECT current_offer_id INTO STRICT base FROM commercial_private.offer_availability WHERE service_code='plan.storefront.base';
 q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1)));
 PERFORM public.commercial_accept_bundle(shop,actor,'sandbox',account::text,(q->>'quoteId')::uuid,op,q->>'quoteHash');
 IF (SELECT sales_mode FROM public.stores WHERE id=shop)<>'storefront'
 OR (commercial_private.rights(shop)->>'allowed')::boolean
 THEN RAISE EXCEPTION 'MODE_PROJECTION_ACCEPTANCE_INVALID';END IF;
 -- Simulate a preexisting stale projection before granting the trial.
 UPDATE public.stores SET sales_mode='catalog' WHERE id=shop;
 PERFORM public.commercial_start_trial(shop,actor,op,true);
 state:=commercial_private.rights(shop);
 IF (SELECT sales_mode FROM public.stores WHERE id=shop)<>'storefront'
 OR state->>'mode'<>'storefront' OR state->>'source'<>'trial'
 OR NOT (state->>'allowed')::boolean
 THEN RAISE EXCEPTION 'MODE_PROJECTION_TRIAL_INVALID';END IF;
 BEGIN
  UPDATE public.stores SET sales_mode='catalog' WHERE id=shop;
  RAISE EXCEPTION 'MODE_PROTECTION_BYPASS';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF EXISTS(SELECT 1 FROM public.billing_charges WHERE store_id=shop)
 OR has_function_privilege('authenticated','commercial_private.project_initial_store_mode()','EXECUTE')
 OR has_function_privilege('service_role','commercial_private.guard_entitled_store_mode()','EXECUTE')
 THEN RAISE EXCEPTION 'MODE_PROJECTION_AUTHORITY_INVALID';END IF;
 RAISE NOTICE 'PASS storefront initial projection, no unpaid entitlement, stale projection repaired by trial, active mode protected';
END $test$;
ROLLBACK;
