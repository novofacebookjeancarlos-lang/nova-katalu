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
 -- A second fenced provider read for the original charge advances the
 -- financial revision but must preserve rights from its first source job.
 IF NOT public.billing_enqueue_asaas(env,account,'synthetic-rebuild-confirmed-replay',
   'PAYMENT_CONFIRMED','pay_rebuild_first')
 THEN RAISE EXCEPTION 'PAID_REPLAY_ENQUEUE_DENIED';END IF;
 lease:=public.billing_claim_job(env,account,'payment');
 IF lease->>'paymentId'<>'pay_rebuild_first'
 THEN RAISE EXCEPTION 'PAID_REPLAY_LEASE_DENIED: %',lease;END IF;
 snapshot:=jsonb_build_object(
  'paymentId','pay_rebuild_first','customer','cus_rebuild_test',
  'subscription','sub_rebuild_test','currency','BRL','method','PIX',
  'amountCents',1988,'originalAmountCents',1988,'refundDoneCents',0,
  'refundItems','[]'::jsonb,'observedAt',clock_timestamp(),
  'status','RECEIVED','dueDate',due);
 result:=public.billing_apply_fenced_payment(env,account,
  (lease->>'id')::bigint,(lease->>'leaseId')::uuid,snapshot);
 IF result<>'applied' THEN RAISE EXCEPTION 'PAID_REPLAY_NOT_FENCED: %',result;END IF;
 IF (SELECT count(*) FROM commercial_private.financial_observations f
     JOIN commercial_private.coverage c ON c.id=f.coverage_id
     WHERE c.charge_id='pay_rebuild_first' AND f.disposition='retain')<2
  OR (commercial_private.rights(shop)->>'allowed')::boolean IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'PAID_REPLAY_REVOKED_OR_FAILED_TO_ADVANCE';END IF;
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
