-- Isolated PG17 integration with Roberto's ORIGINAL fenced financial writer.
-- The scenario uses synthetic provider fields, NEVER real Asaas or manual inserts
-- into observations/coverage/financial_observations/subscription_items.
DO $economic$
DECLARE shop uuid:='20000000-0000-4000-8000-000000000001';
 actor uuid:='10000000-0000-4000-8000-000000000001';
 example_shop uuid; sub_id uuid; env text; account uuid;
 payment jsonb; lease jsonb; result text; rights jsonb;
 due date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 SELECT id INTO example_shop FROM public.stores WHERE slug='nova-rebuild';
 IF example_shop IS NULL THEN RAISE EXCEPTION 'COMMERCIAL_EXAMPLE_STORE_MISSING';END IF;
 SELECT environment INTO env FROM public.platform_billing_environment WHERE singleton;
 account:='90000000-0000-4000-8000-000000000004';
 SELECT id INTO sub_id FROM public.subscriptions
 WHERE store_id=example_shop AND kind='plan';
 IF sub_id IS NULL THEN RAISE EXCEPTION 'COMMERCIAL_SUBSCRIPTION_MISSING';END IF;
 -- Provider-binding here is a fixture stand-in for Roberto's future Asaas
 -- subscription binder. The real financial state is never forged.
 UPDATE public.subscriptions SET provider_id='sub_rebuild_test',
   customer_ref='cus_rebuild_test',first_due_on=due
 WHERE id=sub_id;
 -- Fixture-only remote invoice binding, representing the *explicit* identity
 -- Roberto must persist on Asaas creation. No amount/date matching fallback.
 INSERT INTO commercial_private.operation_payment_bindings(
  operation_id,quote_id,subscription_id,store_id,environment,account_id,
  provider_payment_id,charge_cents,coverage_from,coverage_until_exclusive,kind)
 SELECT op.id,op.quote_id,sub_id,example_shop,env,account::text,
  'pay_rebuild_first',1988,due,(due+interval '1 month')::date,'initial'
 FROM commercial_private.operations op
 WHERE op.contract_id=sub_id AND op.operation_kind='initial';
 IF NOT public.billing_enqueue_asaas(env,account,'synthetic-rebuild-first',
  'PAYMENT_CONFIRMED','pay_rebuild_first')
 THEN RAISE EXCEPTION 'BILLING_ENQUEUE_FAILED';END IF;
 lease:=public.billing_claim_job(env,account,'payment');
 IF lease IS NULL OR lease->>'paymentId'<>'pay_rebuild_first'
 THEN RAISE EXCEPTION 'BILLING_LEASE_FAILED: %',lease;END IF;
 payment:=jsonb_build_object(
  'paymentId','pay_rebuild_first','customer','cus_rebuild_test',
  'subscription','sub_rebuild_test','currency','BRL','method','PIX',
  'amountCents',1988,'originalAmountCents',1988,'refundDoneCents',0,
  'refundItems','[]'::jsonb,'observedAt',clock_timestamp(),
  'status','RECEIVED','dueDate',due);
 result:=public.billing_apply_fenced_payment(env,account,
  (lease->>'id')::bigint,(lease->>'leaseId')::uuid,payment);
 IF result<>'applied' THEN RAISE EXCEPTION 'BILLING_FENCED_PAYMENT_NOT_APPLIED: %',result;END IF;
 IF (SELECT count(*) FROM billing_private.observations o
   WHERE o.payment_id='pay_rebuild_first')<>1
 THEN RAISE EXCEPTION 'ROBERTO_ECONOMIC_OBSERVATION_MISSING';END IF;
 IF (SELECT count(*) FROM commercial_private.financial_observations f
   JOIN commercial_private.coverage c ON c.id=f.coverage_id
   WHERE c.charge_id='pay_rebuild_first' AND f.disposition='retain')<>1
 THEN RAISE EXCEPTION 'ROBERTO_PROJECTION_MISSING'; END IF;
 IF (SELECT count(*) FROM commercial_private.subscription_items
  WHERE subscription_id=sub_id AND ends_on IS NULL)<>3
 THEN RAISE EXCEPTION 'ATOMIC_BASKET_NOT_ACTIVATED';END IF;
 rights:=commercial_private.rights(example_shop);
 IF (rights->>'allowed')::boolean IS DISTINCT FROM true
   OR rights->>'source'<>'paid'
   OR (rights->'limits'->>'products')::integer<>200
   OR (rights->'limits'->>'photos_per_product')::integer<>10
 THEN RAISE EXCEPTION 'FINANCIALLY_VERIFIED_RIGHTS_MISMATCH: %',rights;END IF;
 IF (SELECT count(*) FROM public.subscriptions WHERE store_id=example_shop)<>1
 THEN RAISE EXCEPTION 'FINANCE_WRITER_CREATED_ADDON_SUBSCRIPTION'; END IF;
END $economic$;

-- A *second* synthetic provider GET through Roberto's lease fence reverses the
-- same charge. Neither Adão nor these tests insert a paid/right row manually.
DO $refund$
DECLARE account uuid:='90000000-0000-4000-8000-000000000004';
 env text; shop uuid; lease jsonb; result text; sub_id uuid;
 snapshot jsonb; due date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 SELECT environment INTO env FROM public.platform_billing_environment WHERE singleton;
 SELECT id INTO shop FROM public.stores WHERE slug='nova-rebuild';
 SELECT id INTO sub_id FROM public.subscriptions WHERE store_id=shop AND kind='plan';
 IF NOT public.billing_enqueue_asaas(env,account,'synthetic-rebuild-refund',
   'PAYMENT_REFUNDED','pay_rebuild_first')
 THEN RAISE EXCEPTION 'REFUND_ENQUEUE_DENIED';END IF;
 lease:=public.billing_claim_job(env,account,'payment');
 IF lease->>'paymentId'<>'pay_rebuild_first'
 THEN RAISE EXCEPTION 'REFUND_LEASE_DENIED: %',lease;END IF;
 snapshot:=jsonb_build_object(
  'paymentId','pay_rebuild_first','customer','cus_rebuild_test',
  'subscription','sub_rebuild_test','currency','BRL','method','PIX',
  'amountCents',1988,'originalAmountCents',1988,
  'refundDoneCents',1988,'refundItems',jsonb_build_array(
   jsonb_build_object('status','DONE','cents',1988)),
  'observedAt',clock_timestamp(),'status','REFUNDED','dueDate',due);
 result:=public.billing_apply_fenced_payment(env,account,
  (lease->>'id')::bigint,(lease->>'leaseId')::uuid,snapshot);
 IF result<>'applied' THEN RAISE EXCEPTION 'REFUND_NOT_FENCED: %',result;END IF;
 IF (SELECT count(*) FROM commercial_private.financial_observations f
  JOIN commercial_private.coverage c ON c.id=f.coverage_id
  WHERE c.charge_id='pay_rebuild_first' AND f.disposition='revoke')<>1
 THEN RAISE EXCEPTION 'ROBERTO_REFUND_NOT_PROJECTED';END IF;
 IF (commercial_private.rights(shop)->>'allowed')::boolean IS DISTINCT FROM false
  OR public.store_access_allowed(shop)
  OR (SELECT count(*) FROM commercial_private.subscription_items
      WHERE subscription_id=sub_id)<>3
 THEN RAISE EXCEPTION 'REFUND_FAILED_TO_REVOKE_RIGHTS';END IF;
 IF (SELECT count(*) FROM public.subscriptions WHERE store_id=shop)<>1
 THEN RAISE EXCEPTION 'REFUND_CREATED_DUPLICATE_SUBSCRIPTION';END IF;
END $refund$;
