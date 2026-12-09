INSERT INTO auth.users(id,email,email_confirmed_at) VALUES('91000000-0000-4000-8000-000000000006','roberto-race@example.invalid',now());
CREATE TABLE eva_isolated.roberto_race(id integer PRIMARY KEY,shop uuid NOT NULL,actor uuid NOT NULL,account uuid NOT NULL,quote_id uuid NOT NULL,op uuid NOT NULL,hash text NOT NULL);
DO $$
DECLARE actor uuid:='91000000-0000-4000-8000-000000000006'; account uuid:='91000000-0000-4000-8000-000000000001';
 shop uuid; sub uuid; base uuid; products uuid; photos uuid; domain_offer uuid; q jsonb; terms jsonb; target jsonb; op uuid; op1 uuid;op2 uuid; lease jsonb;snapshot jsonb;
 due date:=(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date; renew date; basket jsonb;
BEGIN
 shop:=public.commercial_ensure_minimal_store(actor,'roberto-race-fixture');
 SELECT current_offer_id INTO STRICT base FROM commercial_private.offer_availability WHERE service_code='plan.catalog.base';
 SELECT current_offer_id INTO STRICT products FROM commercial_private.offer_availability WHERE service_code='expansion.products.plus100';
 SELECT current_offer_id INTO STRICT photos FROM commercial_private.offer_availability WHERE service_code='expansion.photos.plus5';
 SELECT current_offer_id INTO STRICT domain_offer FROM commercial_private.offer_availability WHERE service_code='addon.custom_domain';
 basket:=jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1),jsonb_build_object('offerId',products,'quantity',1),
   jsonb_build_object('offerId',photos,'quantity',1),jsonb_build_object('offerId',domain_offer,'quantity',1));
 q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,basket);op:=gen_random_uuid();
 target:=public.commercial_accept_bundle(shop,actor,'sandbox',account::text,(q->>'quoteId')::uuid,op,q->>'quoteHash');
 sub:=(target->>'subscriptionId')::uuid;PERFORM public.billing_bundle_target(shop,actor,'sandbox',account,op,true);
 UPDATE public.subscriptions SET provider_id='sub_race',customer_ref='cus_race' WHERE id=sub;
 snapshot:=jsonb_build_object('paymentId','pay_race_initial','customer','cus_race','subscription','sub_race','currency','BRL','method','PIX',
 'amountCents',2990,'originalAmountCents',2990,'refundDoneCents',0,'refundItems','[]'::jsonb,'observedAt',clock_timestamp(),'status','RECEIVED','dueDate',due);
 PERFORM public.billing_admit_asaas('sandbox',account,'evt_race_initial','PAYMENT_RECEIVED','pay_race_initial');
 lease:=public.billing_claim_job('sandbox',account,'payment');
 IF public.billing_apply_fenced_payment('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,snapshot)<>'applied' THEN RAISE EXCEPTION 'GROUP_INITIAL';END IF;
 SELECT coverage_until_exclusive INTO renew FROM commercial_private.operation_payment_bindings WHERE provider_payment_id='pay_race_initial';

 -- Both disjoint reductions are quoted against the SAME revision; one must
 -- lose the acceptance race and explicitly re-quote against the new revision.
 q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,basket-2,'next_renewal');
 PERFORM public.billing_price_bundle(shop,actor,'sandbox',account,(q->>'quoteId')::uuid);
 q:=public.commercial_quote_details(shop,actor,(q->>'quoteId')::uuid);
 INSERT INTO eva_isolated.roberto_race VALUES(1,shop,actor,account,(q->>'quoteId')::uuid,gen_random_uuid(),q->>'quoteHash');
 q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,basket-3,'next_renewal');
 PERFORM public.billing_price_bundle(shop,actor,'sandbox',account,(q->>'quoteId')::uuid);
 q:=public.commercial_quote_details(shop,actor,(q->>'quoteId')::uuid);
 INSERT INTO eva_isolated.roberto_race VALUES(2,shop,actor,account,(q->>'quoteId')::uuid,gen_random_uuid(),q->>'quoteHash');
END $$;
