BEGIN;
-- Candidate-only test. Synthetic PG17, no production or provider writes.
DO $core$
DECLARE
 actor uuid; shop uuid; other_shop uuid; base uuid; historical uuid; sub uuid; op uuid;
 account uuid:='92000000-0000-4000-8000-000000000001';
 mode_value text; q jsonb; t jsonb; lease jsonb; payment jsonb; r jsonb;
 amount int; products_offer uuid; photos_offer uuid; expansion_q jsonb; expansion_terms jsonb; expansion_details jsonb; expansion_op uuid; due date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 IF (SELECT id FROM eva_isolated.marker) IS DISTINCT FROM 'synthetic-only'
 THEN RAISE EXCEPTION 'ISOLATED_DATABASE_REQUIRED';END IF;
 UPDATE public.platform_billing_environment SET environment='sandbox' WHERE singleton;
 INSERT INTO billing_private.accounts(environment,account_id,wallet_id)
 VALUES('sandbox',account,'92000000-0000-4000-8000-000000000002');
 FOR mode_value IN SELECT unnest(ARRAY['catalog','storefront']) LOOP
  actor:=gen_random_uuid();op:=gen_random_uuid();
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(actor,'core-'||mode_value||'@example.invalid',now());
  shop:=public.commercial_ensure_minimal_store(actor,'core-'||mode_value);
  SELECT a.current_offer_id INTO STRICT base FROM commercial_private.offer_availability a
    WHERE a.service_code='plan.'||mode_value||'.base';
  SELECT id INTO STRICT historical FROM commercial_private.offers
    WHERE service_code='plan.'||mode_value||'.base' AND price_version='launch-2026-12-v1';
  IF historical=base THEN RAISE EXCEPTION 'CORE_IMMUTABLE_REVISION_NOT_CREATED';END IF;
  BEGIN
   PERFORM public.commercial_quote_bundle(shop,actor,'sandbox',account::text,
    jsonb_build_array(jsonb_build_object('offerId',historical,'quantity',1)));
   RAISE EXCEPTION 'CORE_HISTORICAL_NEW_SALE_ALLOWED';
  EXCEPTION WHEN raise_exception THEN
   IF SQLERRM<>'COMMERCIAL_OFFER_NOT_SELLABLE' THEN RAISE;END IF;
  END;
  q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,
   jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1)));
  amount:=CASE mode_value WHEN 'catalog' THEN 1490 ELSE 1990 END;
  IF (q->>'monthlyTotalCents')::int IS DISTINCT FROM amount THEN RAISE EXCEPTION 'CORE_PRICE_CHANGED';END IF;
  t:=public.commercial_accept_bundle(shop,actor,'sandbox',account::text,(q->>'quoteId')::uuid,op,q->>'quoteHash');
  sub:=(t->>'subscriptionId')::uuid;
  t:=public.billing_bundle_target(shop,actor,'sandbox',account,op,true);
  IF (t->>'amountCents')::int IS DISTINCT FROM amount THEN RAISE EXCEPTION 'CORE_CHARGE_CHANGED';END IF;
  UPDATE public.subscriptions SET provider_id='sub_core_'||mode_value,customer_ref='cus_core_'||mode_value WHERE id=sub;
  UPDATE public.stores SET sales_mode=mode_value,published=public.normalize_storefront_theme(draft,mode_value) WHERE id=shop;
  INSERT INTO public.store_custom_domains(store_id,hostname,cloudflare_id,hostname_status,ssl_status,dns_ready,dns_checked_at)
    VALUES(shop,'www.core-'||mode_value||'.example','fixture-core-'||mode_value,'active','active',true,now());
  IF (commercial_private.rights(shop)->>'allowed')::boolean IS DISTINCT FROM false
    OR (public.custom_domain_route_snapshot(shop)->>'active')::boolean IS DISTINCT FROM false
  THEN RAISE EXCEPTION 'CORE_UNPAID_DOMAIN_ALLOWED';END IF;
  payment:=jsonb_build_object('paymentId','pay_core_'||mode_value,'customer','cus_core_'||mode_value,
    'subscription','sub_core_'||mode_value,'currency','BRL','method','PIX',
    'amountCents',amount,'originalAmountCents',amount,'refundDoneCents',0,'refundItems','[]'::jsonb,
    'observedAt',clock_timestamp(),'status','RECEIVED','dueDate',due);
  PERFORM public.billing_admit_asaas('sandbox',account,'evt_core_'||mode_value,'PAYMENT_RECEIVED','pay_core_'||mode_value);
  lease:=public.billing_claim_job('sandbox',account,'payment');
  IF public.billing_apply_fenced_payment('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,payment)<>'applied'
  THEN RAISE EXCEPTION 'CORE_PAYMENT_FAILED';END IF;
  r:=commercial_private.rights(shop);
  IF r->>'source'<>'paid' OR (r->'limits'->>'products')::int IS DISTINCT FROM 1000
   OR (r->'limits'->>'photos_per_product')::int IS DISTINCT FROM 6
   OR NOT (r->'services' ? 'custom_domain')
   OR (public.custom_domain_route_snapshot(shop)->>'active')::boolean IS DISTINCT FROM true
   OR (SELECT count(*) FROM public.subscriptions WHERE store_id=shop)<>1
   OR (SELECT count(*) FROM commercial_private.subscription_items WHERE subscription_id=sub)<>1
  THEN RAISE EXCEPTION 'CORE_PAID_RIGHTS_INVALID %',r;END IF;
  -- Real canonical quote + financial terms, not a browser-calculated charge.
  SELECT current_offer_id INTO STRICT products_offer FROM commercial_private.offer_availability
   WHERE service_code='expansion.products.plus100';
  SELECT current_offer_id INTO STRICT photos_offer FROM commercial_private.offer_availability
   WHERE service_code='expansion.photos.plus5';
  expansion_q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,
   jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1),
    jsonb_build_object('offerId',products_offer,'quantity',1),
    jsonb_build_object('offerId',photos_offer,'quantity',1)),'next_renewal');
  IF (expansion_q->>'monthlyTotalCents')::int IS DISTINCT FROM amount+780
   OR (expansion_q->>'monthlyDeltaCents')::int IS DISTINCT FROM 780
   OR expansion_q->>'changeKind' IS DISTINCT FROM 'increase'
  THEN RAISE EXCEPTION 'CORE_EXPANSION_QUOTE_INVALID %',expansion_q; END IF;
  expansion_terms:=public.billing_price_bundle(shop,actor,'sandbox',account,(expansion_q->>'quoteId')::uuid);
  IF (expansion_terms->>'chargeCents')::int IS DISTINCT FROM 0
  THEN RAISE EXCEPTION 'CORE_SCHEDULED_EXPANSION_CHARGE %',expansion_terms; END IF;
  expansion_details:=public.commercial_quote_details(shop,actor,(expansion_q->>'quoteId')::uuid);
  expansion_op:=gen_random_uuid();
  PERFORM public.commercial_accept_bundle(shop,actor,'sandbox',account::text,
   (expansion_q->>'quoteId')::uuid,expansion_op,expansion_details->>'quoteHash');
  r:=commercial_private.rights(shop);
  IF (r->'limits'->>'products')::int IS DISTINCT FROM 1000
   OR (r->'limits'->>'photos_per_product')::int IS DISTINCT FROM 6
   OR (SELECT count(*) FROM public.subscriptions WHERE store_id=shop)<>1
  THEN RAISE EXCEPTION 'CORE_UNPAID_EXPANSION_ACTIVATED';END IF;
  UPDATE public.stores SET suspended_at=now() WHERE id=shop;
  IF (public.custom_domain_route_snapshot(shop)->>'active')::boolean IS DISTINCT FROM false
  THEN RAISE EXCEPTION 'CORE_SUSPENSION_DOMAIN_ALLOWED';END IF;
  UPDATE public.stores SET suspended_at=NULL WHERE id=shop;
  UPDATE public.store_custom_domains SET dns_checked_at=now()-interval '25 hours' WHERE store_id=shop;
  IF (public.custom_domain_route_snapshot(shop)->>'active')::boolean IS DISTINCT FROM false
  THEN RAISE EXCEPTION 'CORE_STALE_DNS_ALLOWED';END IF;
  UPDATE public.store_custom_domains SET dns_checked_at=now() WHERE store_id=shop;
  payment:=payment||jsonb_build_object('observedAt',clock_timestamp(),'status','REFUNDED',
   'refundDoneCents',amount,'refundItems',jsonb_build_array(jsonb_build_object('status','DONE','cents',amount)));
  PERFORM public.billing_admit_asaas('sandbox',account,'evt_core_refund_'||mode_value,'PAYMENT_REFUNDED','pay_core_'||mode_value);
  lease:=public.billing_claim_job('sandbox',account,'payment');
  IF public.billing_apply_fenced_payment('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,payment)<>'applied'
  THEN RAISE EXCEPTION 'CORE_REFUND_FAILED';END IF;
  IF (commercial_private.rights(shop)->>'allowed')::boolean IS DISTINCT FROM false
   OR (public.custom_domain_route_snapshot(shop)->>'active')::boolean IS DISTINCT FROM false
  THEN RAISE EXCEPTION 'CORE_REFUND_DOMAIN_ALLOWED';END IF;
 END LOOP;
 RAISE NOTICE 'PASS core plan price, quota, base-only domain, expansion quote, unpaid, suspension, DNS expiry and refund';
END $core$;
ROLLBACK;
