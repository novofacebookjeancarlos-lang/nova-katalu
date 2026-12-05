DO $$
DECLARE actor uuid:='91000000-0000-4000-8000-000000000003'; other uuid:='91000000-0000-4000-8000-000000000004';
 account uuid:='91000000-0000-4000-8000-000000000001'; shop uuid;sub uuid;op uuid:=gen_random_uuid();cutoff date;before_count int;lease jsonb;target jsonb;snapshot jsonb;payment text:='pay_canceled_late';
BEGIN
 SELECT s.id,s.store_id,s.renewal_due_on INTO STRICT sub,shop,cutoff FROM public.subscriptions s JOIN public.stores st ON st.id=s.store_id WHERE st.owner_id=actor AND s.kind='plan';
 SELECT count(*) INTO before_count FROM commercial_private.subscription_items WHERE subscription_id=sub;
 BEGIN PERFORM public.commercial_request_cancellation(shop,other,op,'Fixture cancellation');RAISE EXCEPTION 'CANCEL_TENANT';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 target:=public.commercial_request_cancellation(shop,actor,op,'Fixture cancellation');
 IF target->>'effectiveOn'<>cutoff::text OR target->>'state'<>'requested' OR NOT public.store_access_allowed(shop) THEN RAISE EXCEPTION 'CANCEL_REQUEST %',target;END IF;
 IF public.commercial_request_cancellation(shop,actor,op,'Fixture cancellation')<>target THEN RAISE EXCEPTION 'CANCEL_REPLAY';END IF;
 UPDATE billing_private.jobs SET next_attempt_at=clock_timestamp()+interval '1 day' WHERE kind='recurrence' AND store_id<>shop AND state='queued';
 UPDATE billing_private.jobs SET next_attempt_at=clock_timestamp() WHERE kind='recurrence' AND store_id=shop AND state='queued';
 lease:=public.billing_claim_job('sandbox',account,'recurrence');
 target:=public.billing_recurrence_target('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid);
 IF target->>'action'<>'cancel' OR target->>'dueOn'<>cutoff::text THEN RAISE EXCEPTION 'CANCEL_INTENT %',target;END IF;
 IF public.billing_complete_plan_cancellation('sandbox',account,(lease->>'id')::bigint,gen_random_uuid(),op,'sub_canonical',cutoff) THEN RAISE EXCEPTION 'CANCEL_STALE_LEASE';END IF;
 IF NOT public.billing_complete_plan_cancellation('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,op,'sub_canonical',cutoff) THEN RAISE EXCEPTION 'CANCEL_VERIFY';END IF;
 IF NOT public.store_access_allowed(shop) OR (SELECT count(*) FROM commercial_private.subscription_items WHERE subscription_id=sub)<>before_count
 OR NOT EXISTS(SELECT 1 FROM commercial_private.subscription_items si WHERE si.subscription_id=sub AND si.offer_code='plan.catalog.base' AND commercial_private.item_paid_at(si.id,cutoff-1))
 THEN RAISE EXCEPTION 'CANCEL_EARLY_REVOCATION';END IF;
 snapshot:=jsonb_build_object('paymentId',payment,'customer','cus_canonical','subscription','sub_canonical','currency','BRL','method','PIX','amountCents',2990,'originalAmountCents',2990,
 'refundDoneCents',0,'refundItems','[]'::jsonb,'observedAt',clock_timestamp(),'status','RECEIVED','dueDate',cutoff);
 PERFORM public.billing_admit_asaas('sandbox',account,'evt_cancel_late','PAYMENT_RECEIVED',payment);lease:=public.billing_claim_job('sandbox',account,'payment');
 IF public.billing_apply_fenced_payment('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,snapshot)<>'applied' THEN RAISE EXCEPTION 'CANCEL_LATE_REVIEW';END IF;
 IF NOT EXISTS(SELECT 1 FROM commercial_private.operation_payment_bindings b WHERE b.provider_payment_id=payment AND b.non_entitling)
 OR EXISTS(SELECT 1 FROM commercial_private.coverage c WHERE c.charge_id=payment)
 OR EXISTS(SELECT 1 FROM commercial_private.subscription_items si WHERE si.subscription_id=sub AND commercial_private.item_paid_at(si.id,cutoff))
 OR (SELECT renewal_due_on FROM public.subscriptions WHERE id=sub)<>cutoff
 OR NOT EXISTS(SELECT 1 FROM public.billing_charges WHERE provider_payment_id=payment AND status='paid')
 THEN RAISE EXCEPTION 'CANCEL_LATE_RENEWED';END IF;
 RAISE NOTICE 'PASS owner cancellation, replay, fence, paid rights retained through cutoff, late charge recorded without coverage or renewal';
END $$;

-- Disposable clock-boundary simulation: move ONLY the cutoff in a rolled-back
-- transaction. The real cutoff and immutable paid history remain unchanged.
BEGIN;
DO $$
DECLARE shop uuid;
BEGIN
 SELECT store_id INTO STRICT shop FROM billing_private.plan_cancellations WHERE provider_id='sub_canonical';
 UPDATE billing_private.plan_cancellations SET cutoff=(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date WHERE store_id=shop;
 IF public.store_access_allowed(shop) THEN RAISE EXCEPTION 'CANCEL_CUTOFF_RIGHTS';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.stores WHERE id=shop) OR NOT EXISTS(SELECT 1 FROM public.subscriptions WHERE store_id=shop AND kind='plan') THEN RAISE EXCEPTION 'CANCEL_DATA_DELETED';END IF;
 RAISE NOTICE 'PASS cutoff deny and retained store, rollback clock-boundary fixture';
END $$;
ROLLBACK;
