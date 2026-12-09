-- Run only after replay on an isolated database. No fixture survives the rollback.
BEGIN;
UPDATE public.platform_billing_environment SET environment='production' WHERE singleton;
INSERT INTO billing_private.accounts(environment,account_id,wallet_id)
  VALUES ('production','88000000-0000-4000-8000-000000000001','88000000-0000-4000-8000-000000000002')
  ON CONFLICT (environment) DO UPDATE SET account_id=excluded.account_id,wallet_id=excluded.wallet_id;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
  ('88000000-0000-4000-8000-000000000003','controlled-primary@example.invalid',now()),
  ('88000000-0000-4000-8000-000000000004','controlled-other@example.invalid',now()),
  ('88000000-0000-4000-8000-000000000005','controlled-expired@example.invalid',now()),
  ('88000000-0000-4000-8000-000000000006','controlled-admin@example.invalid',now());
INSERT INTO public.platform_admins(user_id) VALUES ('88000000-0000-4000-8000-000000000006');

DO $$
DECLARE
  account uuid:='88000000-0000-4000-8000-000000000001';
  actor uuid:='88000000-0000-4000-8000-000000000003';
  other uuid:='88000000-0000-4000-8000-000000000004';
  expired_actor uuid:='88000000-0000-4000-8000-000000000005';
  admin uuid:='88000000-0000-4000-8000-000000000006';
  approval uuid:=gen_random_uuid(); expired_approval uuid:=gen_random_uuid();
  shop uuid; other_shop uuid; expired_shop uuid; catalog_offer uuid; storefront_offer uuid; extra_offer uuid;
  q jsonb; wrong_q jsonb; target jsonb; grant_until timestamptz; revoked_at timestamptz;
  op uuid:=gen_random_uuid(); expired_op uuid:=gen_random_uuid(); sub_id uuid; due date; renewal date;
  payment jsonb; lease jsonb; stage text; effect text;
BEGIN
  shop:=public.commercial_ensure_minimal_store(actor,'controlled-sale-primary');
  other_shop:=public.commercial_ensure_minimal_store(other,'controlled-sale-other');
  expired_shop:=public.commercial_ensure_minimal_store(expired_actor,'controlled-sale-expired');
  SELECT current_offer_id INTO STRICT catalog_offer FROM commercial_private.offer_availability WHERE service_code='plan.catalog.base';
  SELECT current_offer_id INTO STRICT storefront_offer FROM commercial_private.offer_availability WHERE service_code='plan.storefront.base';

  IF public.billing_initial_sale_allowed(shop,actor,account) THEN RAISE EXCEPTION 'UNAPPROVED_ACCESS'; END IF;
  q:=public.commercial_quote_bundle(shop,actor,'production',account::text,
     jsonb_build_array(jsonb_build_object('offerId',catalog_offer,'quantity',1)));
  BEGIN
    PERFORM public.commercial_accept_bundle(shop,actor,'production',account::text,(q->>'quoteId')::uuid,op,q->>'quoteHash');
    RAISE EXCEPTION 'UNAPPROVED_ACCEPT';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  grant_until:=billing_private.enable_initial_sale(approval,shop,actor,account,'plan.catalog.base',1490,'owner approval fixture A');
  IF grant_until IS DISTINCT FROM billing_private.enable_initial_sale(
    approval,shop,actor,account,'plan.catalog.base',1490,'owner approval fixture A')
    OR grant_until NOT BETWEEN clock_timestamp()+interval '119 minutes' AND clock_timestamp()+interval '2 hours'
    OR NOT public.billing_initial_sale_allowed(shop,actor,account)
    OR public.billing_initial_sale_allowed(shop,other,account)
    OR public.billing_initial_sale_allowed(other_shop,other,account)
    OR public.billing_initial_sale_allowed(shop,actor,gen_random_uuid())
  THEN RAISE EXCEPTION 'GRANT_SCOPE_OR_REPLAY'; END IF;
  IF has_table_privilege('service_role','billing_private.initial_sale_grants','UPDATE')
    OR has_function_privilege('service_role','billing_private.enable_initial_sale(uuid,uuid,uuid,uuid,text,integer,text)','EXECUTE')
    OR has_function_privilege('service_role','billing_private.revoke_initial_sale(uuid,text)','EXECUTE')
    OR has_function_privilege('authenticated','public.billing_claim_initial_bundle(uuid,uuid,text,uuid,uuid,text,text)','EXECUTE')
  THEN RAISE EXCEPTION 'GRANT_PRIVILEGE'; END IF;

  wrong_q:=public.commercial_quote_bundle(shop,actor,'production',account::text,
     jsonb_build_array(jsonb_build_object('offerId',storefront_offer,'quantity',1)));
  BEGIN
    PERFORM public.commercial_accept_bundle(shop,actor,'production',account::text,
      (wrong_q->>'quoteId')::uuid,gen_random_uuid(),wrong_q->>'quoteHash');
    RAISE EXCEPTION 'WRONG_PLAN_ACCEPTED';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  UPDATE commercial_private.offer_definitions SET status='available' WHERE code='expansion.products.plus100';
  extra_offer:=public.commercial_control_publish_price(admin,'expansion.products.plus100','fixture-extra',500,true,true);
  wrong_q:=public.commercial_quote_bundle(shop,actor,'production',account::text,
    jsonb_build_array(jsonb_build_object('offerId',catalog_offer,'quantity',1),jsonb_build_object('offerId',extra_offer,'quantity',1)));
  BEGIN
    PERFORM public.commercial_accept_bundle(shop,actor,'production',account::text,
      (wrong_q->>'quoteId')::uuid,gen_random_uuid(),wrong_q->>'quoteHash');
    RAISE EXCEPTION 'EXTRA_ACCEPTED';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  UPDATE billing_private.initial_sale_grants SET monthly_cents=1491 WHERE approval_id=approval;
  BEGIN
    PERFORM public.commercial_accept_bundle(shop,actor,'production',account::text,(q->>'quoteId')::uuid,op,q->>'quoteHash');
    RAISE EXCEPTION 'WRONG_AMOUNT_ACCEPTED';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE billing_private.initial_sale_grants SET monthly_cents=1490 WHERE approval_id=approval;

  target:=public.commercial_accept_bundle(shop,actor,'production',account::text,(q->>'quoteId')::uuid,op,q->>'quoteHash');
  sub_id:=(target->>'subscriptionId')::uuid;
  IF NOT (public.commercial_accept_bundle(shop,actor,'production',account::text,
    (q->>'quoteId')::uuid,op,q->>'quoteHash')->>'reused')::boolean
  THEN RAISE EXCEPTION 'ACCEPT_REPLAY_NOT_REUSED'; END IF;
  BEGIN
    PERFORM public.commercial_accept_bundle(shop,actor,'production',account::text,
      (q->>'quoteId')::uuid,gen_random_uuid(),q->>'quoteHash');
    RAISE EXCEPTION 'REPLAY_WITH_DIFFERENT_OPERATION_ALLOWED';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM<>'COMMERCIAL_IDEMPOTENCY_CONFLICT' THEN RAISE; END IF;
  END;

  target:=public.billing_bundle_target(shop,actor,'production',account,op,true);
  due:=(target->>'dueOn')::date;
  IF (target->>'amountCents')::integer<>1490 OR public.store_access_allowed(shop)
  THEN RAISE EXCEPTION 'TARGET_NOT_PENDING_CATALOG'; END IF;
  BEGIN
    PERFORM public.billing_claim_initial_bundle(shop,other,'production',account,op,'customer');
    RAISE EXCEPTION 'CROSS_ACTOR_CLAIM';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  FOREACH stage IN ARRAY ARRAY['customer','subscription'] LOOP
    IF stage='subscription' THEN
      UPDATE public.subscriptions SET customer_ref='cus_controlled_sale',customer_creating_since=NULL WHERE id=sub_id;
    END IF;
    IF NOT public.billing_claim_initial_bundle(
        shop,actor,'production',account,op,stage,CASE WHEN stage='subscription' THEN 'cus_controlled_sale' END)
      OR public.billing_claim_initial_bundle(
        shop,actor,'production',account,op,stage,CASE WHEN stage='subscription' THEN 'cus_controlled_sale' END)
    THEN RAISE EXCEPTION 'CLAIM_NOT_EXCLUSIVE %',stage; END IF;
  END LOOP;

  PERFORM billing_private.enable_initial_sale(
    expired_approval,expired_shop,expired_actor,account,'plan.catalog.base',1490,'owner approval fixture B');
  q:=public.commercial_quote_bundle(expired_shop,expired_actor,'production',account::text,
     jsonb_build_array(jsonb_build_object('offerId',catalog_offer,'quantity',1)));
  PERFORM public.commercial_accept_bundle(expired_shop,expired_actor,'production',account::text,
     (q->>'quoteId')::uuid,expired_op,q->>'quoteHash');
  PERFORM public.billing_bundle_target(expired_shop,expired_actor,'production',account,expired_op,true);
  UPDATE billing_private.initial_sale_grants g
    SET enabled_at=g.enabled_at-interval '3 hours',expires_at=g.expires_at-interval '3 hours'
    WHERE approval_id=expired_approval;
  IF public.billing_initial_sale_allowed(expired_shop,expired_actor,account)
    OR public.billing_claim_initial_bundle(expired_shop,expired_actor,'production',account,expired_op,'customer')
  THEN RAISE EXCEPTION 'EXPIRED_CLAIM_ALLOWED'; END IF;

  revoked_at:=billing_private.revoke_initial_sale(approval,'Owner revoked after submission');
  IF revoked_at IS DISTINCT FROM billing_private.revoke_initial_sale(approval,'Retry owner revocation')
    OR public.billing_initial_sale_allowed(shop,actor,account)
    OR public.billing_claim_initial_bundle(shop,actor,'production',account,op,'subscription','cus_controlled_sale')
    OR NOT (public.billing_bundle_target(shop,actor,'production',account,op,false)->>'reserved')::boolean
  THEN RAISE EXCEPTION 'REVOCATION_OR_READ_ONLY_RECOVERY'; END IF;

  UPDATE public.subscriptions SET provider_id='sub_controlled_sale',creating_since=NULL WHERE id=sub_id;
  payment:=jsonb_build_object('paymentId','pay_controlled_sale_first','customer','cus_controlled_sale',
    'subscription','sub_controlled_sale','currency','BRL','method','PIX','amountCents',1490,'originalAmountCents',1490,
    'refundDoneCents',0,'refundItems','[]'::jsonb,'observedAt',clock_timestamp(),'status','RECEIVED','dueDate',due);
  PERFORM public.billing_admit_asaas('production',account,'evt_controlled_sale_first','PAYMENT_RECEIVED','pay_controlled_sale_first');
  PERFORM public.billing_admit_asaas('production',account,'evt_controlled_sale_first','PAYMENT_RECEIVED','pay_controlled_sale_first');
  lease:=public.billing_claim_job('production',account,'payment');
  effect:=public.billing_apply_fenced_payment('production',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,payment);
  IF effect IS DISTINCT FROM 'applied' OR NOT public.store_access_allowed(shop)
  THEN RAISE EXCEPTION 'REVOKED_GRANT_BLOCKED_PAID_ACTIVATION: %',effect; END IF;

  SELECT coverage_until_exclusive INTO STRICT renewal FROM commercial_private.operation_payment_bindings
    WHERE provider_payment_id='pay_controlled_sale_first';
  payment:=payment||jsonb_build_object('paymentId','pay_controlled_sale_renewal','dueDate',renewal,'observedAt',clock_timestamp());
  PERFORM public.billing_admit_asaas('production',account,'evt_controlled_sale_renewal','PAYMENT_RECEIVED','pay_controlled_sale_renewal');
  lease:=public.billing_claim_job('production',account,'payment');
  effect:=public.billing_apply_fenced_payment('production',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,payment);
  IF effect IS DISTINCT FROM 'applied'
    OR (SELECT count(*) FROM commercial_private.operation_payment_bindings WHERE subscription_id=sub_id)<>2
    OR EXISTS (SELECT 1 FROM billing_private.accounts WHERE environment='production' AND production_sales_approved)
  THEN RAISE EXCEPTION 'REVOKED_GRANT_BLOCKED_RENEWAL_OR_ENABLED_PUBLIC_SALES'; END IF;
  RAISE NOTICE 'PASS controlled Catalog initial sale, scope, amount, replay, expiry, revoke, activation and recurring payment';
END $$;
ROLLBACK;
