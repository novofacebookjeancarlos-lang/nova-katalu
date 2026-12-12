-- Disposable PG17 only. Synthetic financial observation is NOT Asaas homologation.
-- Verify first unpaid invoice cannot create public/panel/AI rights or reserve quota.
INSERT INTO public.personalized_contract_terms(
 contract_id,store_id,kind,revision,price_table_version,effective_from,
 sales_mode,max_products,max_photos_per_product,base_cents,monthly_cents)
SELECT b.id,b.store_id,'plan',1,'pg17-first-pay-v1',current_date,
 s.sales_mode,5,4,b.monthly_cents,b.monthly_cents
FROM public.subscriptions b JOIN public.stores s ON s.id=b.store_id
WHERE b.store_id='20000000-0000-4000-8000-000000000001' AND b.kind='plan';

INSERT INTO public.personalized_contract_state(contract_id,store_id,active_terms_id)
SELECT t.contract_id,t.store_id,t.id FROM public.personalized_contract_terms t
WHERE t.store_id='20000000-0000-4000-8000-000000000001' AND t.kind='plan';

INSERT INTO public.personalized_usage_counters(store_id,product_count,initialized_at)
VALUES('20000000-0000-4000-8000-000000000001',1,now())
ON CONFLICT(store_id) DO UPDATE SET product_count=1,initialized_at=now();

UPDATE public.subscriptions b SET
 status='active',first_due_on=(now() AT TIME ZONE 'America/Sao_Paulo')::date-7,
 paid_until=(now() AT TIME ZONE 'America/Sao_Paulo')::date-1,
 customer_ref='cus_unpaid_synthetic',
 provider_environment=(SELECT environment FROM public.platform_billing_environment WHERE singleton)
WHERE b.store_id='20000000-0000-4000-8000-000000000001' AND b.kind='plan';

SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);

DO $check$
DECLARE shop uuid:='20000000-0000-4000-8000-000000000001';
 actor uuid:='10000000-0000-4000-8000-000000000001';
 other uuid:='20000000-0000-4000-8000-000000000002';
 p_env text; observed text; before_count integer;
BEGIN
 SELECT environment INTO p_env FROM public.platform_billing_environment WHERE singleton;
 IF personalized_private.billing_state(shop)<>'unavailable'
  OR public.store_access_allowed(shop)
  OR public.merchant_paid_access(shop)
  OR ai_private.merchant_access(shop,actor)
  OR public.personalized_trial_access(shop)
 THEN RAISE EXCEPTION 'UNPAID_STORE_AUTHORIZED';END IF;
 BEGIN
  PERFORM personalized_private.current_limits(shop);
  RAISE EXCEPTION 'UNPAID_LIMITS_EXPOSED';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.merchant_plan_limits(shop);
  RAISE EXCEPTION 'UNPAID_MERCHANT_LIMITS_EXPOSED';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 SELECT count(*) INTO before_count FROM commercial_private.usage_reservations WHERE store_id=shop;
 BEGIN
  PERFORM commercial_private.reserve_product_creation(shop,actor,p_env,
   '90000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000095',1);
  RAISE EXCEPTION 'UNPAID_PRODUCT_QUOTA_BYPASS';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM<>'COMMERCIAL_ENTITLEMENT_DENIED' THEN RAISE;END IF;
 END;
 IF (SELECT count(*) FROM commercial_private.usage_reservations WHERE store_id=shop)<>before_count
 THEN RAISE EXCEPTION 'UNPAID_RESERVATION_LEAK';END IF;
 IF public.store_access_allowed(other) OR public.merchant_paid_access(other)
  OR ai_private.merchant_access(other,actor)
 THEN RAISE EXCEPTION 'TENANT_SCOPE_BYPASS';END IF;
END $check$;
-- Valid trial is free but not automatically active just because the row exists.
WITH trial_clock AS (SELECT now()-interval '1 day' AS started_at)
INSERT INTO public.personalized_trials(
 store_id,actor_id,contract_id,terms_id,started_at,ends_at,first_due_on)
SELECT t.store_id,'10000000-0000-4000-8000-000000000001',
 t.contract_id,t.id,clock.started_at,clock.started_at+interval '720 hours',
 ((clock.started_at+interval '720 hours') AT TIME ZONE 'America/Sao_Paulo')::date
FROM public.personalized_contract_terms t CROSS JOIN trial_clock clock
WHERE t.store_id='20000000-0000-4000-8000-000000000001' AND t.kind='plan';

DO $check$
BEGIN
 IF public.personalized_trial_access('20000000-0000-4000-8000-000000000001')
  OR public.store_access_allowed('20000000-0000-4000-8000-000000000001')
 THEN RAISE EXCEPTION 'UNREADY_TRIAL_GRANTED';END IF;
END $check$;

UPDATE public.personalized_trials SET billing_ready_at=now()
WHERE store_id='20000000-0000-4000-8000-000000000001';
DO $check$
BEGIN
 IF personalized_private.billing_state('20000000-0000-4000-8000-000000000001')<>'trial'
  OR NOT public.store_access_allowed('20000000-0000-4000-8000-000000000001')
  OR NOT public.merchant_paid_access('20000000-0000-4000-8000-000000000001')
  OR (SELECT product_limit FROM personalized_private.current_limits('20000000-0000-4000-8000-000000000001'))<>5
 THEN RAISE EXCEPTION 'VALID_TRIAL_DENIED'; END IF;
END $check$;
UPDATE public.personalized_trials SET revoked_at=now()
WHERE store_id='20000000-0000-4000-8000-000000000001';

-- Courtesy is a named, expiring, revocable grant.
INSERT INTO control_private.store_courtesies(store_id,terms_id,granted_by,valid_until,reason)
SELECT t.store_id,t.id,'10000000-0000-4000-8000-000000000003',
 (now() AT TIME ZONE 'America/Sao_Paulo')::date+10,'isolated test courtesy'
FROM public.personalized_contract_terms t
WHERE t.store_id='20000000-0000-4000-8000-000000000001';
DO $check$
BEGIN
 IF personalized_private.billing_state('20000000-0000-4000-8000-000000000001')<>'courtesy'
  OR NOT public.store_access_allowed('20000000-0000-4000-8000-000000000001')
  OR (SELECT product_limit FROM personalized_private.current_limits('20000000-0000-4000-8000-000000000001'))<>5
 THEN RAISE EXCEPTION 'VALID_COURTESY_DENIED';END IF;
END $check$;
UPDATE control_private.store_courtesies SET revoked_at=now()
WHERE store_id='20000000-0000-4000-8000-000000000001';

-- Lifetime is supported without manufacturing a paid charge or active plan.
INSERT INTO public.legacy_lifetime_grants(
 store_id,max_products,max_photos_per_product,sales_mode,granted_by,evidence_reference)
SELECT s.id,12,8,s.sales_mode,'10000000-0000-4000-8000-000000000003','synthetic-admin-audit-ref'
FROM public.stores s WHERE s.id='20000000-0000-4000-8000-000000000001';
DO $check$
DECLARE shop uuid:='20000000-0000-4000-8000-000000000001';
 actor uuid:='10000000-0000-4000-8000-000000000001';
 r jsonb; n integer; p_env text;
BEGIN
 IF personalized_private.billing_state(shop)<>'lifetime'
  OR NOT public.store_access_allowed(shop) OR NOT public.merchant_paid_access(shop)
  OR NOT ai_private.merchant_access(shop,actor)
  OR (SELECT product_limit FROM personalized_private.current_limits(shop))<>12
  OR (public.merchant_plan_limits(shop)->>'maxProducts')::integer<>12
 THEN RAISE EXCEPTION 'VALID_LIFETIME_DENIED';END IF;
 SELECT environment INTO p_env FROM public.platform_billing_environment WHERE singleton;
 r:=commercial_private.reserve_product_creation(shop,actor,p_env,
  '90000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000096',1);
 IF r->>'reservationId' IS NULL OR r->>'reused'<>'false' THEN
  RAISE EXCEPTION 'LIFETIME_RESERVATION_MISSING';END IF;
 IF (SELECT grant_id FROM commercial_private.usage_reservations
     WHERE id=(r->>'reservationId')::uuid)<>'lifetime:'||shop::text
 THEN RAISE EXCEPTION 'LIFETIME_RESERVATION_NOT_GRANT';END IF;
 IF (commercial_private.reserve_product_creation(shop,actor,p_env,
  '90000000-0000-4000-8000-000000000001',
  'b0000000-0000-4000-8000-000000000096',1)->>'reused')<>'true'
 THEN RAISE EXCEPTION 'LIFETIME_RESERVATION_REPLAY';END IF;

END $check$;
UPDATE public.legacy_lifetime_grants SET revoked_at=now()
WHERE store_id='20000000-0000-4000-8000-000000000001';
-- Previously reserved operation cannot be replayed after the grant is revoked.
DO $check$
DECLARE shop uuid:='20000000-0000-4000-8000-000000000001';
 actor uuid:='10000000-0000-4000-8000-000000000001';
 p_env text; reservation_id uuid;
BEGIN
 SELECT environment INTO p_env FROM public.platform_billing_environment WHERE singleton;
 BEGIN
  PERFORM commercial_private.reserve_product_creation(shop,actor,p_env,
   '90000000-0000-4000-8000-000000000001',
   'b0000000-0000-4000-8000-000000000096',1);
  RAISE EXCEPTION 'REVOKED_GRANT_REPLAY_AUTHORIZED';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM<>'COMMERCIAL_ENTITLEMENT_DENIED' THEN RAISE; END IF;
 END;
 SELECT id INTO reservation_id FROM commercial_private.usage_reservations
 WHERE operation_id='b0000000-0000-4000-8000-000000000096' AND store_id=shop;
 IF NOT commercial_private.release_usage(reservation_id,
  'b0000000-0000-4000-8000-000000000096',actor)
 THEN RAISE EXCEPTION 'LIFETIME_RESERVATION_RELEASE'; END IF;
END $check$;

-- Synthetic settled payment evidence tests predicate only; never call this
-- a successful Asaas integration or a manually granted commercial coverage.
UPDATE public.billing_charges c SET status='paid',
 due_on=(now() AT TIME ZONE 'America/Sao_Paulo')::date,
 observed_at=now()
WHERE c.store_id='20000000-0000-4000-8000-000000000001'
 AND c.provider_payment_id='pay_eva_fixture';
UPDATE public.subscriptions b SET status='active',paid_until=(
 SELECT (c.due_on+INTERVAL '1 month')::date-1 FROM public.billing_charges c
 WHERE c.entitlement_id=b.id AND c.provider_payment_id='pay_eva_fixture')
WHERE b.store_id='20000000-0000-4000-8000-000000000001' AND b.kind='plan';
DO $check$
BEGIN
 IF personalized_private.billing_state('20000000-0000-4000-8000-000000000001')<>'current'
  OR NOT public.store_access_allowed('20000000-0000-4000-8000-000000000001')
  OR NOT ai_private.merchant_access('20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001')
 THEN RAISE EXCEPTION 'PAID_PERIOD_DENIED';END IF;
END $check$;
-- Reversal must trump stale paid_until.
UPDATE public.billing_charges SET status='reversed'
WHERE provider_payment_id='pay_eva_fixture';
DO $check$
BEGIN
 IF public.store_access_allowed('20000000-0000-4000-8000-000000000001')
  OR public.merchant_paid_access('20000000-0000-4000-8000-000000000001')
 THEN RAISE EXCEPTION 'REVERSED_PAYMENT_AUTHORIZED';END IF;
END $check$;

-- Renewal grace is allowed ONLY after a genuine synthetic settled cycle.
UPDATE public.billing_charges SET status='paid',
 due_on=((now() AT TIME ZONE 'America/Sao_Paulo')::date-INTERVAL '1 month')::date
WHERE provider_payment_id='pay_eva_fixture';
UPDATE public.subscriptions b SET status='late',paid_until=(
 SELECT (c.due_on+INTERVAL '1 month')::date-1 FROM public.billing_charges c
 WHERE c.entitlement_id=b.id AND c.provider_payment_id='pay_eva_fixture')
WHERE b.store_id='20000000-0000-4000-8000-000000000001' AND b.kind='plan';
DO $check$
DECLARE actual text; expected text; today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
 paid_end date;
BEGIN
 SELECT b.paid_until INTO paid_end FROM public.subscriptions b
 WHERE b.store_id='20000000-0000-4000-8000-000000000001' AND b.kind='plan';
 expected:=case
  when paid_end>=today then 'current'
  when today>=paid_end+8 then 'support_locked'
  when today>=paid_end+4 then 'grace_panel'
  else 'grace_public' end;
 actual:=personalized_private.billing_state('20000000-0000-4000-8000-000000000001');
 IF actual<>expected THEN RAISE EXCEPTION 'VERIFIED_RENEWAL_GRACE_EXPECTED %, GOT %',expected,actual;END IF;
 IF expected='grace_panel' AND (
  public.store_access_allowed('20000000-0000-4000-8000-000000000001')
  OR NOT public.merchant_paid_access('20000000-0000-4000-8000-000000000001'))
 THEN RAISE EXCEPTION 'PANEL_ONLY_GRACE_SCOPE'; END IF;
END $check$;
-- An actual paid cycle that expired more than 7 days ago can lock support.
UPDATE public.billing_charges SET due_on=(
 (now() AT TIME ZONE 'America/Sao_Paulo')::date-INTERVAL '1 month'-INTERVAL '20 days')::date
WHERE provider_payment_id='pay_eva_fixture';
UPDATE public.subscriptions b SET paid_until=(
 SELECT (c.due_on+INTERVAL '1 month')::date-1 FROM public.billing_charges c
 WHERE c.entitlement_id=b.id AND c.provider_payment_id='pay_eva_fixture')
WHERE b.store_id='20000000-0000-4000-8000-000000000001' AND b.kind='plan';
DO $check$
DECLARE shop uuid:='20000000-0000-4000-8000-000000000001';
BEGIN
 IF personalized_private.billing_state(shop)<>'support_locked' THEN
  RAISE EXCEPTION 'PAID_RENEWAL_NOT_LOCKED';END IF;
 IF NOT personalized_private.mark_support_lock(shop) THEN
  RAISE EXCEPTION 'PAID_RENEWAL_LOCK_NOT_PERSISTED';END IF;
 IF (SELECT support_lock_due_on FROM public.personalized_contract_state WHERE store_id=shop)
  IS DISTINCT FROM (SELECT paid_until+1 FROM public.subscriptions WHERE store_id=shop AND kind='plan')
 THEN RAISE EXCEPTION 'PAID_RENEWAL_LOCK_DUE_INVALID';END IF;
END $check$;
-- Cancellation is never permission for renewed grace after the paid period.
UPDATE public.personalized_contract_state SET support_locked_at=NULL,support_lock_due_on=NULL
WHERE store_id='20000000-0000-4000-8000-000000000001';
UPDATE public.subscriptions SET cancel_at_period_end=true
WHERE store_id='20000000-0000-4000-8000-000000000001' AND kind='plan';
DO $check$
BEGIN
 IF personalized_private.billing_state('20000000-0000-4000-8000-000000000001')<>'unavailable'
 THEN RAISE EXCEPTION 'CANCELLED_RENEWAL_GRACE_ALLOWED'; END IF;
END $check$;
-- Cross-environment requests cannot reuse the store's paid proof.
DO $check$
DECLARE p_env text; wrong_env text;
BEGIN
 SELECT environment INTO p_env FROM public.platform_billing_environment WHERE singleton;
 wrong_env:=CASE WHEN p_env='sandbox' THEN 'production' ELSE 'sandbox' END;
 BEGIN
  PERFORM commercial_private.reserve_product_creation(
   '20000000-0000-4000-8000-000000000001',
   '10000000-0000-4000-8000-000000000001',
   wrong_env,'90000000-0000-4000-8000-000000000001',
   'b0000000-0000-4000-8000-000000000097',1);
  RAISE EXCEPTION 'CROSS_ENVIRONMENT_USAGE_ALLOWED';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT IN ('COMMERCIAL_ACCOUNT_UNVERIFIED','COMMERCIAL_ENTITLEMENT_DENIED')
  THEN RAISE;END IF;
 END;
END $check$;
