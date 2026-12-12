-- Real PG17 only: no external payment, object storage, or production.
BEGIN;
DO $trial$
DECLARE actor uuid:=gen_random_uuid(); admin uuid:=gen_random_uuid(); shop uuid; base uuid; extra uuid; env text; account text; quote jsonb; op uuid:=gen_random_uuid();
BEGIN
 SELECT environment INTO STRICT env FROM public.platform_billing_environment WHERE singleton;
 -- A synthetic account is required before any test quote. Never authorize production.
 UPDATE public.platform_billing_environment SET environment='sandbox' WHERE singleton;
 INSERT INTO billing_private.accounts(environment,account_id,wallet_id)
 VALUES('sandbox','91000000-0000-4000-8000-000000000061','91000000-0000-4000-8000-000000000062') ON CONFLICT DO NOTHING;
 SELECT account_id::text INTO STRICT account FROM billing_private.accounts WHERE environment='sandbox';
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(actor,'eva-trial-extra@example.invalid',now()),(admin,'eva-trial-admin@example.invalid',now());
 INSERT INTO public.platform_admins(user_id) VALUES(admin);
 SELECT current_offer_id INTO STRICT base FROM commercial_private.offer_availability WHERE service_code='plan.catalog.base';
 -- Only test-local publication; the transaction is rolled back.
 PERFORM public.commercial_control_define_offer(admin,'expansion.products.plus100','+100','expansion','any',100,0,NULL,'{}',100,NULL,'available');
 extra:=public.commercial_control_publish_price(admin,'expansion.products.plus100','eva-regression-only',990,true,true);
 shop:=public.commercial_ensure_minimal_store(actor,'eva-trial-extra');
 quote:=public.commercial_quote_bundle(shop,actor,'sandbox',account,jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1),jsonb_build_object('offerId',extra,'quantity',1)));
 PERFORM public.commercial_accept_bundle(shop,actor,'sandbox',account,(quote->>'quoteId')::uuid,op,quote->>'quoteHash');
 BEGIN
  PERFORM public.commercial_start_trial(shop,actor,op,true);
  RAISE EXCEPTION 'TRIAL_EXPANSION_GRANTED';
 EXCEPTION WHEN insufficient_privilege THEN
  IF SQLERRM<>'COMMERCIAL_TRIAL_BASE_ONLY' THEN RAISE;END IF;
 END;
 IF EXISTS(SELECT 1 FROM commercial_private.grants WHERE store_id=shop)
 OR (commercial_private.rights(shop)->>'allowed')::boolean IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'TRIAL_UNPAID_RIGHT_GRANTED';END IF;
 RAISE NOTICE 'PASS base-only self-service trial: paid expansion cannot be granted';
END $trial$;
ROLLBACK;

BEGIN;
DO $media$
DECLARE owner_id uuid:=gen_random_uuid(); shop uuid; op uuid:=gen_random_uuid();
 k text; first jsonb; second jsonb; old_lease uuid; new_lease uuid;
BEGIN
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(owner_id,'eva-media-recovery@example.invalid',now());
 shop:=public.commercial_ensure_minimal_store(owner_id,'eva-media-recovery');
 k:='vitrina-import/'||shop::text||'/'||op::text||'/'||gen_random_uuid()::text||'.webp';
 INSERT INTO public.media_temp_uploads(store_id,operation_id,object_key,object_bytes,sha256,content_type,cleanup_requested,lease_until)
 VALUES(shop,op,k,2048,repeat('a',64),'image/webp',true,clock_timestamp()-interval '1 second');
 PERFORM set_config('request.jwt.claim.role','service_role',true);
 SELECT x INTO STRICT first FROM jsonb_array_elements(public.media_temp_claim_cleanup(50)) x WHERE x->>'key'=k;
 old_lease:=(first->>'lease')::uuid;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(public.media_temp_claim_cleanup(50)) x WHERE x->>'key'=k)
 THEN RAISE EXCEPTION 'MEDIA_LIVE_LEASE_STOLEN';END IF;
 UPDATE public.media_temp_uploads SET lease_until=clock_timestamp()-interval '1 second' WHERE store_id=shop AND object_key=k;
 BEGIN
  PERFORM public.media_temp_finish_cleanup(shop,k,old_lease,true);
  RAISE EXCEPTION 'MEDIA_EXPIRED_LEASE_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 SELECT x INTO STRICT second FROM jsonb_array_elements(public.media_temp_claim_cleanup(50)) x WHERE x->>'key'=k;
 new_lease:=(second->>'lease')::uuid;
 IF new_lease IS NULL OR new_lease=old_lease THEN RAISE EXCEPTION 'MEDIA_LEASE_NOT_ROTATED';END IF;
 BEGIN
  PERFORM public.media_temp_finish_cleanup(shop,k,old_lease,true);
  RAISE EXCEPTION 'MEDIA_OLD_LEASE_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF public.media_temp_finish_cleanup(shop,k,new_lease,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'MEDIA_FINISH_FAILED';END IF;
 IF (SELECT state FROM public.media_temp_uploads WHERE store_id=shop AND object_key=k)<>'deleted'
 OR (SELECT count(*) FROM public.media_temp_audit WHERE store_id=shop AND object_key=k AND outcome='deleted')<>1
 THEN RAISE EXCEPTION 'MEDIA_RECOVERY_FAILED';END IF;
 RAISE NOTICE 'PASS expired cleanup claim reissued, live and stale leases fenced, deletion audited once';
END $media$;
ROLLBACK;

BEGIN;
DO $mfa$
DECLARE actor uuid:=gen_random_uuid(); factor uuid:=gen_random_uuid(); sess uuid:=gen_random_uuid(); exp text:=extract(epoch from now()+interval '1 hour')::bigint::text;
BEGIN
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(actor,'eva-finance-live-mfa@example.invalid',now());
 INSERT INTO public.platform_admins(user_id) VALUES(actor);
 INSERT INTO auth.mfa_factors(id,user_id,factor_type,status) VALUES(factor,actor,'totp','verified');
 INSERT INTO auth.sessions(id,user_id,aal,not_after,factor_id) VALUES(sess,actor,'aal1',now()+interval '1 hour',factor);
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM set_config('request.jwt.claim.role','authenticated',true);
 PERFORM set_config('request.jwt.claim.aal','aal2',true);
 PERFORM set_config('request.jwt.claim.session_id',sess::text,true);
 PERFORM set_config('request.jwt.claim.exp',exp,true);
 BEGIN PERFORM public.billing_finance_overview_v3(); RAISE EXCEPTION 'FINANCE_AAL1_ACCEPTED'; EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.billing_canonical_invoices(NULL,10,0); RAISE EXCEPTION 'INVOICES_AAL1_ACCEPTED'; EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.billing_control_payment_identity('pay_fixture_only'); RAISE EXCEPTION 'PAYMENT_AAL1_ACCEPTED'; EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 UPDATE auth.sessions SET aal='aal2' WHERE id=sess;
 PERFORM public.billing_finance_overview_v3();
 PERFORM public.billing_canonical_invoices(NULL,10,0);
 PERFORM public.billing_control_payment_identity('pay_fixture_only');
 PERFORM set_config('request.jwt.claim.exp','0',true);
 BEGIN PERFORM public.billing_finance_overview_v3(); RAISE EXCEPTION 'FINANCE_EXPIRED_TOKEN_ACCEPTED'; EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('request.jwt.claim.exp',exp,true);
 UPDATE auth.mfa_factors SET status='unverified' WHERE id=factor;
 BEGIN PERFORM public.billing_canonical_invoices(NULL,10,0); RAISE EXCEPTION 'INVOICES_INVALID_FACTOR_ACCEPTED'; EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 UPDATE auth.mfa_factors SET status='verified' WHERE id=factor;
 DELETE FROM auth.sessions WHERE id=sess;
 BEGIN PERFORM public.billing_control_payment_identity('pay_fixture_only'); RAISE EXCEPTION 'PAYMENT_REVOKED_SESSION_ACCEPTED'; EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 RAISE NOTICE 'PASS live MFA at direct financial RPC boundaries: factor/session and expiry';
END $mfa$;
ROLLBACK;
