-- Separate disposable tenant, disjoint reductions, immutable item allocations.
DO $$
DECLARE actor uuid:='91000000-0000-4000-8000-000000000004'; account uuid:='91000000-0000-4000-8000-000000000001';
 shop uuid; sub uuid; base uuid; products uuid; photos uuid; domain_offer uuid; q jsonb; terms jsonb; target jsonb; op uuid; op1 uuid;op2 uuid; lease jsonb;snapshot jsonb;
 due date:=(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date; renew date; basket jsonb;
BEGIN
 shop:=public.commercial_ensure_minimal_store(actor,'roberto-group-fixture');
 SELECT current_offer_id INTO STRICT base FROM commercial_private.offer_availability WHERE service_code='plan.catalog.base';
 SELECT current_offer_id INTO STRICT products FROM commercial_private.offer_availability WHERE service_code='expansion.products.plus100';
 SELECT current_offer_id INTO STRICT photos FROM commercial_private.offer_availability WHERE service_code='expansion.photos.plus5';
 SELECT current_offer_id INTO STRICT domain_offer FROM commercial_private.offer_availability WHERE service_code='addon.custom_domain';
 basket:=jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1),jsonb_build_object('offerId',products,'quantity',1),
   jsonb_build_object('offerId',photos,'quantity',1),jsonb_build_object('offerId',domain_offer,'quantity',1));
 q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,basket);op:=gen_random_uuid();
 target:=public.commercial_accept_bundle(shop,actor,'sandbox',account::text,(q->>'quoteId')::uuid,op,q->>'quoteHash');
 sub:=(target->>'subscriptionId')::uuid;PERFORM public.billing_bundle_target(shop,actor,'sandbox',account,op,true);
 UPDATE public.subscriptions SET provider_id='sub_group',customer_ref='cus_group' WHERE id=sub;
 snapshot:=jsonb_build_object('paymentId','pay_group_initial','customer','cus_group','subscription','sub_group','currency','BRL','method','PIX',
 'amountCents',2990,'originalAmountCents',2990,'refundDoneCents',0,'refundItems','[]'::jsonb,'observedAt',clock_timestamp(),'status','RECEIVED','dueDate',due);
 PERFORM public.billing_admit_asaas('sandbox',account,'evt_group_initial','PAYMENT_RECEIVED','pay_group_initial');
 lease:=public.billing_claim_job('sandbox',account,'payment');
 IF public.billing_apply_fenced_payment('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,snapshot)<>'applied' THEN RAISE EXCEPTION 'GROUP_INITIAL';END IF;
 SELECT coverage_until_exclusive INTO renew FROM commercial_private.operation_payment_bindings WHERE provider_payment_id='pay_group_initial';
 -- Remove photos, then domain, keeping products and base.
 basket:=basket-2;
 q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,basket,'next_renewal');
 PERFORM public.billing_price_bundle(shop,actor,'sandbox',account,(q->>'quoteId')::uuid);
 q:=public.commercial_quote_details(shop,actor,(q->>'quoteId')::uuid);op1:=gen_random_uuid();
 PERFORM public.commercial_accept_bundle(shop,actor,'sandbox',account::text,(q->>'quoteId')::uuid,op1,q->>'quoteHash');
 PERFORM public.commercial_accept_bundle(shop,actor,'sandbox',account::text,(q->>'quoteId')::uuid,op1,q->>'quoteHash');
 basket:=basket-2;
 q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,basket,'next_renewal');
 PERFORM public.billing_price_bundle(shop,actor,'sandbox',account,(q->>'quoteId')::uuid);
 q:=public.commercial_quote_details(shop,actor,(q->>'quoteId')::uuid);op2:=gen_random_uuid();
 PERFORM public.commercial_accept_bundle(shop,actor,'sandbox',account::text,(q->>'quoteId')::uuid,op2,q->>'quoteHash');
 IF (commercial_private.rights(shop)->'limits'->>'photos_per_product')::int<>10 OR NOT (commercial_private.rights(shop)->'services'?'custom_domain') THEN RAISE EXCEPTION 'EARLY_REDUCTION';END IF;
 -- Claim only this fixture's queue; previous test left earlier unrelated jobs.
 UPDATE billing_private.jobs SET next_attempt_at=clock_timestamp()+interval '1 day' WHERE kind='recurrence' AND store_id<>shop AND state='queued';
 lease:=public.billing_claim_job('sandbox',account,'recurrence');
 target:=public.billing_recurrence_target('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid);
 IF (target->>'nextCents')::int<>1890 THEN RAISE EXCEPTION 'GROUP_TARGET %',target;END IF;
 IF NOT public.billing_complete_recurrence('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,1890,renew) THEN RAISE EXCEPTION 'GROUP_SYNC';END IF;
 snapshot:=snapshot||jsonb_build_object('paymentId','pay_group_renew','amountCents',1890,'originalAmountCents',1890,'dueDate',renew,'observedAt',clock_timestamp());
 PERFORM public.billing_admit_asaas('sandbox',account,'evt_group_renew','PAYMENT_RECEIVED','pay_group_renew');
 lease:=public.billing_claim_job('sandbox',account,'payment');
 IF public.billing_apply_fenced_payment('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,snapshot)<>'applied' THEN RAISE EXCEPTION 'GROUP_RENEW';END IF;
 IF (SELECT count(*) FROM commercial_private.renewal_binding_operations g JOIN commercial_private.operation_payment_bindings b ON b.id=g.binding_id WHERE b.provider_payment_id='pay_group_renew')<>2
 OR (SELECT count(*) FROM commercial_private.operations WHERE id IN(op1,op2) AND state='confirmed')<>2
 OR (SELECT sum(ic.allocated_cents) FROM commercial_private.item_coverage ic JOIN commercial_private.coverage c ON c.id=ic.coverage_id WHERE c.charge_id='pay_group_renew')<>1890
 OR (SELECT count(*) FROM commercial_private.subscription_items si WHERE si.subscription_id=sub AND commercial_private.item_paid_at(si.id,renew))<>2
 OR (SELECT count(*) FROM commercial_private.subscription_items si WHERE si.subscription_id=sub AND commercial_private.item_paid_at(si.id,renew-1))<>4 THEN RAISE EXCEPTION 'GROUP_PROVENANCE';END IF;
 PERFORM public.billing_admit_asaas('sandbox',account,'evt_group_renew_repeat','PAYMENT_RECEIVED','pay_group_renew');
 lease:=public.billing_claim_job('sandbox',account,'payment');
 PERFORM public.billing_apply_fenced_payment('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,snapshot||jsonb_build_object('observedAt',clock_timestamp()));
 IF (SELECT count(*) FROM commercial_private.subscription_items WHERE subscription_id=sub)<>4 THEN RAISE EXCEPTION 'GROUP_REPLAY';END IF;
 RAISE NOTICE 'PASS two independent scheduled reductions, 1890 consolidated renewal, old rights until anchor, exact group and replay';
END $$;
