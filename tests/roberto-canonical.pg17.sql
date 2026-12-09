-- All offer prices and provider identities below are disposable fixtures.
UPDATE public.platform_billing_environment SET environment='sandbox' WHERE singleton;
INSERT INTO billing_private.accounts(environment,account_id,wallet_id)
 VALUES('sandbox','91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000002');
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('91000000-0000-4000-8000-000000000003','canonical@example.invalid',now()),
 ('91000000-0000-4000-8000-000000000004','canonical-other@example.invalid',now()),
 ('91000000-0000-4000-8000-000000000005','canonical-admin@example.invalid',now());
INSERT INTO public.platform_admins(user_id) VALUES('91000000-0000-4000-8000-000000000005');
UPDATE commercial_private.offer_definitions SET status='available' WHERE code IN ('expansion.products.plus100','expansion.photos.plus5','addon.custom_domain');
DO $$
DECLARE actor uuid:='91000000-0000-4000-8000-000000000003'; admin uuid:='91000000-0000-4000-8000-000000000005';
 other uuid:='91000000-0000-4000-8000-000000000004'; account uuid:='91000000-0000-4000-8000-000000000001';
 shop uuid; sub uuid; base uuid; products uuid; photos uuid; domain_offer uuid;
 q jsonb; terms jsonb; target jsonb; rights jsonb; op uuid; op2 uuid; lease jsonb; snapshot jsonb;
 base_units integer;
 due date:=(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date; renew date;
 basket jsonb; next_basket jsonb; pay1 text:='pay_canonical_base'; pay2 text:='pay_canonical_bundle'; pay3 text:='pay_canonical_domain';
BEGIN
 shop:=public.commercial_ensure_minimal_store(actor,'roberto-canonical-fixture');
 SELECT current_offer_id INTO STRICT base FROM commercial_private.offer_availability WHERE service_code='plan.catalog.base';
 SELECT product_units INTO STRICT base_units FROM commercial_private.offer_definitions WHERE code='plan.catalog.base';
 products:=public.commercial_control_publish_price(admin,'expansion.products.plus100','fixture-only',400,true,true);
 photos:=public.commercial_control_publish_price(admin,'expansion.photos.plus5','fixture-only',300,true,true);
 domain_offer:=public.commercial_control_publish_price(admin,'addon.custom_domain','fixture-only',800,true,true);
 basket:=jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1));
 q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,basket);
 op:=gen_random_uuid();
 target:=public.commercial_accept_bundle(shop,actor,'sandbox',account::text,(q->>'quoteId')::uuid,op,q->>'quoteHash');
 sub:=(target->>'subscriptionId')::uuid;
 target:=public.billing_bundle_target(shop,actor,'sandbox',account,op,true);
 IF target->>'kind'<>'initial' OR (target->>'amountCents')::int<>1490 OR public.store_access_allowed(shop)
 THEN RAISE EXCEPTION 'INITIAL_RESERVATION_FAILED: %',target;END IF;
 BEGIN
   PERFORM public.billing_bundle_target(shop,other,'sandbox',account,op,true);
   RAISE EXCEPTION 'CROSS_TENANT_ALLOWED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 -- Synthetic provider identity only; never insert a paid invoice or rights.
 UPDATE public.subscriptions SET provider_id='sub_canonical',customer_ref='cus_canonical' WHERE id=sub;
 snapshot:=jsonb_build_object('paymentId',pay1,'customer','cus_canonical','subscription','sub_canonical',
 'currency','BRL','method','PIX','amountCents',1490,'originalAmountCents',1490,'refundDoneCents',0,'refundItems','[]'::jsonb,
 'observedAt',clock_timestamp(),'status','RECEIVED','dueDate',due);
 PERFORM public.billing_admit_asaas('sandbox',account,'evt_canonical_base','PAYMENT_RECEIVED',pay1);
 lease:=public.billing_claim_job('sandbox',account,'payment');
 IF public.billing_apply_fenced_payment('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,snapshot)<>'applied'
 THEN RAISE EXCEPTION 'INITIAL_APPLY_FAILED';END IF;
 IF NOT public.store_access_allowed(shop) OR (SELECT count(*) FROM commercial_private.item_coverage ic
 JOIN commercial_private.subscription_items i ON i.id=ic.subscription_item_id WHERE i.subscription_id=sub)<>1
 THEN RAISE EXCEPTION 'INITIAL_RIGHTS_FAILED';END IF;
 SELECT coverage_until_exclusive INTO renew FROM commercial_private.operation_payment_bindings WHERE provider_payment_id=pay1;
 RAISE NOTICE 'PASS base 1490, one subscription, real fenced writer and initial item allocation';
 -- Below minimum: no artificial charge.
 next_basket:=basket||jsonb_build_array(jsonb_build_object('offerId',products,'quantity',1));
 q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,next_basket);
 terms:=public.billing_price_bundle(shop,actor,'sandbox',account,(q->>'quoteId')::uuid);
 IF (terms->>'proportionalCents')::int<>400 OR (terms->>'chargeCents')::int<>0 OR terms->>'operationKind'<>'next_renewal'
 THEN RAISE EXCEPTION 'MINIMUM_POLICY_FAILED %',terms;END IF;
 -- Two items combined reach the minimum; accept once.
 next_basket:=next_basket||jsonb_build_array(jsonb_build_object('offerId',photos,'quantity',1));
 q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,next_basket);
 terms:=public.billing_price_bundle(shop,actor,'sandbox',account,(q->>'quoteId')::uuid);
 IF (terms->>'chargeCents')::int<>700 THEN RAISE EXCEPTION 'COMBINED_PRICE_FAILED %',terms;END IF;
 q:=public.commercial_quote_details(shop,actor,(q->>'quoteId')::uuid);
 op:=gen_random_uuid();
 target:=public.commercial_accept_bundle(shop,actor,'sandbox',account::text,(q->>'quoteId')::uuid,op,q->>'quoteHash');
 target:=public.billing_bundle_target(shop,actor,'sandbox',account,op,true);
 IF (target->>'amountCents')::int<>700 OR NOT public.billing_claim_bundle_pix(shop,actor,'sandbox',account,op)
 OR public.billing_claim_bundle_pix(shop,actor,'sandbox',account,op)
 THEN RAISE EXCEPTION 'PROPORTIONAL_RESERVATION_FAILED';END IF;
 -- While first Pix pending, different addon may be reserved; no double charging prior delta.
 next_basket:=next_basket||jsonb_build_array(jsonb_build_object('offerId',domain_offer,'quantity',1));
 q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,next_basket);
 terms:=public.billing_price_bundle(shop,actor,'sandbox',account,(q->>'quoteId')::uuid);
 IF (terms->>'chargeCents')::int<>800 THEN RAISE EXCEPTION 'DISJOINT_PRICE_FAILED %',terms;END IF;
 q:=public.commercial_quote_details(shop,actor,(q->>'quoteId')::uuid);
 op2:=gen_random_uuid();
 target:=public.commercial_accept_bundle(shop,actor,'sandbox',account::text,(q->>'quoteId')::uuid,op2,q->>'quoteHash');
 target:=public.billing_bundle_target(shop,actor,'sandbox',account,op2,true);
 IF NOT public.billing_claim_bundle_pix(shop,actor,'sandbox',account,op2) THEN RAISE EXCEPTION 'SECOND_CLAIM_FAILED';END IF;
 -- Payment of the second accepted operation arrives first.
 snapshot:=jsonb_build_object('paymentId',pay3,'customer','cus_canonical','externalReference','katalu-commercial-'||op2::text,
 'currency','BRL','method','PIX','amountCents',800,'originalAmountCents',800,'refundDoneCents',0,'refundItems','[]'::jsonb,
 'observedAt',clock_timestamp(),'status','RECEIVED','dueDate',due,'paidOn',due);
 PERFORM public.billing_admit_asaas('sandbox',account,'evt_canonical_domain','PAYMENT_RECEIVED',pay3);
 lease:=public.billing_claim_job('sandbox',account,'payment');
 IF public.billing_apply_fenced_payment('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,snapshot)<>'applied'
 THEN RAISE EXCEPTION 'DOMAIN_APPLY_FAILED';END IF;
 rights:=commercial_private.rights(shop);
 IF NOT (rights->'services' ? 'custom_domain') OR (rights->'limits'->>'products')::int<>base_units
 OR (rights->'limits'->>'photos_per_product')::int<>5
 THEN RAISE EXCEPTION 'PENDING_RIGHTS_LEAK %',rights;END IF;
 snapshot:=snapshot||jsonb_build_object('paymentId',pay2,'externalReference','katalu-commercial-'||op::text,
  'amountCents',700,'originalAmountCents',700,'observedAt',clock_timestamp());
 PERFORM public.billing_admit_asaas('sandbox',account,'evt_canonical_bundle','PAYMENT_RECEIVED',pay2);
 PERFORM public.billing_admit_asaas('sandbox',account,'evt_canonical_bundle','PAYMENT_RECEIVED',pay2);
 lease:=public.billing_claim_job('sandbox',account,'payment');
 IF public.billing_apply_fenced_payment('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,snapshot)<>'applied'
 THEN RAISE EXCEPTION 'COMBINED_APPLY_FAILED';END IF;
 rights:=commercial_private.rights(shop);
 IF (rights->'limits'->>'products')::int<>base_units+100 OR (rights->'limits'->>'photos_per_product')::int<>10
 OR NOT (rights->'services' ? 'custom_domain') OR (SELECT count(*) FROM public.subscriptions WHERE store_id=shop)<>1
 OR (SELECT count(*) FROM commercial_private.operation_payment_bindings WHERE subscription_id=sub)<>3
 OR EXISTS(SELECT 1 FROM commercial_private.operation_payment_bindings b WHERE b.subscription_id=sub AND
   b.charge_cents<>(SELECT coalesce(sum(ic.allocated_cents),0) FROM commercial_private.item_coverage ic
     JOIN commercial_private.coverage c ON c.id=ic.coverage_id WHERE c.charge_id=b.provider_payment_id))
 THEN RAISE EXCEPTION 'CONSOLIDATED_RIGHTS_OR_ALLOCATION_FAILED %',rights;END IF;
 IF (SELECT sum(i.monthly_line_cents) FROM commercial_private.subscription_items i WHERE i.subscription_id=sub AND commercial_private.item_paid_at(i.id,due))<>2990
 THEN RAISE EXCEPTION 'CONSOLIDATED_AMOUNT_FAILED';END IF;
 RAISE NOTICE 'PASS minimum, combined Pix 700, disjoint domain 800, reversed arrival, exact invoice allocations, one subscription, target 2990';
 -- The same queue delivers the provider update; generic acknowledgement is forbidden.
 lease:=public.billing_claim_job('sandbox',account,'recurrence');
 target:=public.billing_recurrence_target('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid);
 IF (target->>'nextCents')::int<>2990 OR target->>'subscriptionId'<>'sub_canonical' OR target->>'dueOn'<>renew::text
 THEN RAISE EXCEPTION 'RECURRENCE_INTENT_FAILED %',target;END IF;
 IF public.billing_complete_recurrence('sandbox',account,(lease->>'id')::bigint,gen_random_uuid(),2990,renew)
 THEN RAISE EXCEPTION 'RECURRENCE_STALE_LEASE_ACCEPTED';END IF;
 IF NOT public.billing_complete_recurrence('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,2990,renew)
 THEN RAISE EXCEPTION 'RECURRENCE_COMPLETE_FAILED';END IF;
 IF (SELECT monthly_cents FROM public.subscriptions WHERE id=sub)<>2990 THEN RAISE EXCEPTION 'RECURRENCE_LOCAL_VALUE';END IF;
 RAISE NOTICE 'PASS same durable queue, consolidated provider intent, stale lease denied';
 -- Renewal at the true shared anchor: synthetic paid observation for next cycle.
 snapshot:=jsonb_build_object('paymentId','pay_canonical_renew','customer','cus_canonical','subscription','sub_canonical',
 'currency','BRL','method','PIX','amountCents',2990,'originalAmountCents',2990,'refundDoneCents',0,'refundItems','[]'::jsonb,
 'observedAt',clock_timestamp(),'status','RECEIVED','dueDate',renew);
 PERFORM public.billing_admit_asaas('sandbox',account,'evt_canonical_renew','PAYMENT_RECEIVED','pay_canonical_renew');
 lease:=public.billing_claim_job('sandbox',account,'payment');
 IF public.billing_apply_fenced_payment('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,snapshot)<>'applied'
 THEN RAISE EXCEPTION 'RENEWAL_APPLY_FAILED';END IF;
 IF (SELECT sum(ic.allocated_cents) FROM commercial_private.item_coverage ic JOIN commercial_private.coverage c ON c.id=ic.coverage_id
  WHERE c.charge_id='pay_canonical_renew')<>2990
 OR (SELECT count(*) FROM commercial_private.subscription_items WHERE subscription_id=sub)<>4
 THEN RAISE EXCEPTION 'RENEWAL_ALLOCATION_FAILED';END IF;
 IF (SELECT sum((l->>'allocatedCents')::int) FROM jsonb_array_elements(billing_private.canonical_invoice_lines('pay_canonical_renew')) l)<>2990
 THEN RAISE EXCEPTION 'INVOICE_READ_ALLOCATION_FAILED';END IF;
 target:=public.billing_merchant_snapshot(shop,actor,'sandbox',account);
 IF (target->>'verifiedMonthlyCents')::int<>2990 THEN RAISE EXCEPTION 'MERCHANT_SNAPSHOT_FAILED';END IF;
 RAISE NOTICE 'PASS renewal 2990, four immutable contracted items, canonical merchant invoice read';
 -- Refund a proportional charge only. Preserve all independent paid rights.
 snapshot:=jsonb_build_object('paymentId',pay3,'customer','cus_canonical','externalReference','katalu-commercial-'||op2::text,
 'currency','BRL','method','PIX','amountCents',800,'originalAmountCents',800,'refundDoneCents',800,
 'refundItems',jsonb_build_array(jsonb_build_object('status','DONE','cents',800)),
 'observedAt',clock_timestamp(),'status','REFUNDED','dueDate',due);
 PERFORM public.billing_admit_asaas('sandbox',account,'evt_canonical_domain_refund','PAYMENT_REFUNDED',pay3);
 lease:=public.billing_claim_job('sandbox',account,'payment');
 IF public.billing_apply_fenced_payment('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,snapshot)<>'applied'
 THEN RAISE EXCEPTION 'REFUND_FAILED';END IF;
 rights:=commercial_private.rights(shop);
 IF (rights->'services' ? 'custom_domain') IS DISTINCT FROM (base_units=500) OR EXISTS(SELECT 1 FROM commercial_private.subscription_items i WHERE i.subscription_id=sub AND i.offer_code='addon.custom_domain' AND commercial_private.item_paid_at(i.id,due)) OR (rights->'limits'->>'products')::int<>base_units+100 OR NOT public.store_access_allowed(shop)
 THEN RAISE EXCEPTION 'REFUND_SCOPE_FAILED %',rights;END IF;
 RAISE NOTICE 'PASS proportional refund revokes paid addon evidence; included base domain remains';
END $$;
