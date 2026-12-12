BEGIN;
-- Executed only inside a disposable PG17 transaction after canonical replay.
-- No legacy addon rows, fake entitlement function, hosted DB or provider calls.
DO $premium$
DECLARE
 actor uuid:='92000000-0000-4000-8000-000000000003';
 other uuid:='92000000-0000-4000-8000-000000000004';
 admin uuid:='92000000-0000-4000-8000-000000000005';
 account uuid:='92000000-0000-4000-8000-000000000001';
 shop uuid; other_shop uuid; sub uuid; op uuid:=gen_random_uuid();
 base uuid; domain_offer uuid; feed_offer uuid; new_base uuid; new_domain uuid; historic_quote jsonb; q jsonb; t jsonb; lease jsonb;
 payment jsonb; d jsonb; f jsonb; rights jsonb; amount int;
 due date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
 midnight timestamptz:=(due+1)::timestamp AT TIME ZONE 'America/Sao_Paulo';
BEGIN
 IF (SELECT id FROM eva_isolated.marker) IS DISTINCT FROM 'synthetic-only'
 THEN RAISE EXCEPTION 'ISOLATED_DATABASE_REQUIRED'; END IF;
 UPDATE public.platform_billing_environment SET environment='sandbox' WHERE singleton;
 INSERT INTO billing_private.accounts(environment,account_id,wallet_id)
 VALUES('sandbox',account,'92000000-0000-4000-8000-000000000002');
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 (actor,'premium-cache@example.invalid',now()),(other,'premium-other@example.invalid',now()),
 (admin,'premium-admin@example.invalid',now());
 INSERT INTO public.platform_admins(user_id) VALUES(admin);
 -- Exercise the same existing commercial authority used by Control, rather than
 -- writing draft definitions directly. No hosted data or real prices.
 PERFORM public.commercial_control_define_offer(admin,'addon.custom_domain','Domínio próprio','addon','any',0,0,'custom_domain',ARRAY[]::text[],1,NULL,'available');
 PERFORM public.commercial_control_define_offer(admin,'addon.google_shopping','Google Shopping','addon','storefront',0,0,'google_shopping',ARRAY['plan.storefront.base'],1,NULL,'available');
 SELECT current_offer_id INTO STRICT base FROM commercial_private.offer_availability WHERE service_code='plan.storefront.base';
 domain_offer:=public.commercial_control_publish_price(admin,'addon.custom_domain','premium-fixture',800,false,true);
 feed_offer:=public.commercial_control_publish_price(admin,'addon.google_shopping','premium-fixture',900,false,true);
 shop:=public.commercial_ensure_minimal_store(actor,'premium-cache-fixture');
 other_shop:=public.commercial_ensure_minimal_store(other,'premium-other-fixture');
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(public.commercial_catalog(shop)) x
  WHERE x->>'code' IN ('addon.custom_domain','addon.google_shopping') AND x->>'state'='available')
 THEN RAISE EXCEPTION 'PREMIUM_PAUSED_OFFER_PUBLIC';END IF;
 BEGIN
  PERFORM public.commercial_quote_bundle(shop,actor,'sandbox',account::text,jsonb_build_array(
   jsonb_build_object('offerId',base,'quantity',1),jsonb_build_object('offerId',domain_offer,'quantity',1)));
  RAISE EXCEPTION 'PREMIUM_PAUSED_QUOTE_ALLOWED';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'COMMERCIAL_OFFER_NOT_SELLABLE' THEN RAISE;END IF;
 END;
 IF NOT public.commercial_control_availability(admin,'addon.custom_domain',true,true)
 OR NOT public.commercial_control_availability(admin,'addon.google_shopping',true,true)
 THEN RAISE EXCEPTION 'PREMIUM_CONTROL_ENABLE_FAILED';END IF;
 IF (SELECT count(*) FROM jsonb_array_elements(public.commercial_catalog(shop)) x
  WHERE x->>'code' IN ('addon.custom_domain','addon.google_shopping') AND x->>'state'='available')<>2
 THEN RAISE EXCEPTION 'PREMIUM_CATALOG_NOT_AVAILABLE';END IF;
 q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,jsonb_build_array(
  jsonb_build_object('offerId',base,'quantity',1),
  jsonb_build_object('offerId',domain_offer,'quantity',1),
  jsonb_build_object('offerId',feed_offer,'quantity',1)));
 t:=public.commercial_accept_bundle(shop,actor,'sandbox',account::text,(q->>'quoteId')::uuid,op,q->>'quoteHash');
 sub:=(t->>'subscriptionId')::uuid;
 t:=public.billing_bundle_target(shop,actor,'sandbox',account,op,true);
 amount:=(t->>'amountCents')::int;
 IF amount IS DISTINCT FROM 3690 THEN RAISE EXCEPTION 'PREMIUM_INITIAL_PRICE_INVALID %',t; END IF;
 UPDATE public.subscriptions SET provider_id='sub_premium_cache',customer_ref='cus_premium_cache' WHERE id=sub;
 UPDATE public.stores SET sales_mode='storefront',published=public.normalize_storefront_theme(draft,'storefront')
 WHERE id IN (shop,other_shop);
 INSERT INTO public.store_custom_domains(store_id,hostname,cloudflare_id,hostname_status,ssl_status,dns_ready,dns_checked_at)
 VALUES(shop,'www.premium-cache.example','fixture-premium','active','active',true,now()),
 (other_shop,'www.premium-other.example','fixture-other','active','active',true,now());
 INSERT INTO public.google_feed_settings(store_id,enabled,verified_host)
 VALUES(shop,true,'www.premium-cache.example'),(other_shop,true,'www.premium-other.example');
 UPDATE public.storefront_checkout_runtime SET enabled=true,environment='sandbox' WHERE singleton;
 INSERT INTO public.commerce_connections(store_id,provider,encrypted_access,encrypted_refresh,expires_at,environment)
 VALUES(shop,'mercadopago','fixture-access','fixture-refresh',now()+interval '1 day','sandbox'),
 (other_shop,'mercadopago','fixture-other-access','fixture-other-refresh',now()+interval '1 day','sandbox');
 d:=public.custom_domain_route_snapshot(shop); f:=public.google_feed_access(shop);
 IF (d->>'active')::boolean IS DISTINCT FROM false OR (f->>'allowed')::boolean IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'UNPAID_PREMIUM_AUTHORIZED'; END IF;
 payment:=jsonb_build_object('paymentId','pay_premium_cache','customer','cus_premium_cache',
 'subscription','sub_premium_cache','currency','BRL','method','PIX',
 'amountCents',amount,'originalAmountCents',amount,'refundDoneCents',0,'refundItems','[]'::jsonb,
 'observedAt',clock_timestamp(),'status','RECEIVED','dueDate',due);
 PERFORM public.billing_admit_asaas('sandbox',account,'evt_premium_cache','PAYMENT_RECEIVED','pay_premium_cache');
 lease:=public.billing_claim_job('sandbox',account,'payment');
 IF public.billing_apply_fenced_payment('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,payment)<>'applied'
 THEN RAISE EXCEPTION 'PREMIUM_CANONICAL_PAYMENT_FAILED'; END IF;
 rights:=commercial_private.rights(shop);
 IF NOT (rights->'services' ?& ARRAY['custom_domain','google_shopping'])
 OR EXISTS(SELECT 1 FROM public.subscriptions WHERE store_id=shop AND kind<>'plan')
 OR EXISTS(SELECT 1 FROM public.store_addon_pilots WHERE store_id=shop)
 THEN RAISE EXCEPTION 'PREMIUM_FIXTURE_NOT_CANONICAL %',rights; END IF;
 d:=public.custom_domain_route_snapshot(shop); f:=public.google_feed_access(shop);
 IF (d->>'active')::boolean IS DISTINCT FROM true OR (f->>'allowed')::boolean IS DISTINCT FROM true
 OR d->>'storeId' IS DISTINCT FROM shop::text OR f->>'host' IS DISTINCT FROM d->>'host'
 OR NOT coalesce((d->>'validUntil')::timestamptz>now() AND (f->>'validUntil')::timestamptz>now(),false)
 OR (d->>'validUntil')::timestamptz>least(midnight,now()+interval '20 minutes')
 OR (f->>'validUntil')::timestamptz>(d->>'validUntil')::timestamptz
 THEN RAISE EXCEPTION 'PREMIUM_CANONICAL_CACHE_INVALID'; END IF;
 IF (public.custom_domain_route_snapshot(other_shop)->>'active')::boolean IS DISTINCT FROM false
 OR (public.google_feed_access(other_shop)->>'allowed')::boolean IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'PREMIUM_CROSS_TENANT'; END IF;

 -- New Control prices must not replace the contract's existing prices.
 new_base:=public.commercial_control_publish_price(admin,'plan.storefront.base','premium-reprice-fixture',2990,true,true);
 new_domain:=public.commercial_control_publish_price(admin,'addon.custom_domain','premium-reprice-fixture',1200,false,true);
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(commercial_private.projected_items(shop)) x
  WHERE x->>'offerId'=base::text AND (x->>'monthlyUnitCents')::int=1990)
 THEN RAISE EXCEPTION 'PREMIUM_HISTORIC_ID_MISSING';END IF;
 historic_quote:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,jsonb_build_array(
  jsonb_build_object('offerId',base,'quantity',1),jsonb_build_object('offerId',domain_offer,'quantity',1)),'next_renewal');
 IF historic_quote->>'changeKind'<>'reduction' OR (historic_quote->>'monthlyTotalCents')::int<>2790
 THEN RAISE EXCEPTION 'PREMIUM_HISTORIC_PRICE_CHANGED %',historic_quote;END IF;
 BEGIN
  PERFORM public.commercial_quote_bundle(other_shop,other,'sandbox',account::text,jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1)));
  RAISE EXCEPTION 'PREMIUM_HISTORIC_NEW_SALE';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'COMMERCIAL_OFFER_NOT_SELLABLE' THEN RAISE;END IF;
 END;
 BEGIN
  PERFORM public.commercial_quote_bundle(shop,actor,'sandbox',account::text,jsonb_build_array(
   jsonb_build_object('offerId',new_base,'quantity',1),jsonb_build_object('offerId',domain_offer,'quantity',1)),'next_renewal');
  RAISE EXCEPTION 'PREMIUM_REPRICE_WITHOUT_POLICY';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'COMMERCIAL_CONTRACT_PRICE_CHANGE_DENIED' THEN RAISE;END IF;
 END;
 -- Pausing new sales must not revoke already paid rights.
 IF NOT public.commercial_control_availability(admin,'addon.custom_domain',false,true)
 THEN RAISE EXCEPTION 'PREMIUM_CONTROL_PAUSE_FAILED';END IF;
 IF NOT (commercial_private.rights(shop)->'services' ? 'custom_domain')
 OR (public.custom_domain_route_snapshot(shop)->>'active')::boolean IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'PREMIUM_PAUSE_REVOKED_PAID_RIGHT';END IF;
 UPDATE public.store_custom_domains SET dns_checked_at=now()-interval '25 hours' WHERE store_id=shop;
 IF (public.custom_domain_route_snapshot(shop)->>'active')::boolean IS DISTINCT FROM false
 OR public.google_feed_access(shop)->>'host' IS DISTINCT FROM 'premium-cache-fixture.kataluu.com.br'
 THEN RAISE EXCEPTION 'PREMIUM_STALE_DNS_NOT_REVOKED'; END IF;
 UPDATE public.store_custom_domains SET dns_checked_at=now() WHERE store_id=shop;
 UPDATE public.stores SET suspended_at=now() WHERE id=shop;
 IF (public.custom_domain_route_snapshot(shop)->>'active')::boolean IS DISTINCT FROM false
 OR (public.google_feed_access(shop)->>'allowed')::boolean IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'PREMIUM_SUSPENSION_IGNORED'; END IF;
 UPDATE public.stores SET suspended_at=null WHERE id=shop;
 UPDATE public.storefront_checkout_runtime SET enabled=false WHERE singleton;
 IF (public.google_feed_access(shop)->>'allowed')::boolean IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'PREMIUM_CHECKOUT_DISABLED_IGNORED'; END IF;
 UPDATE public.storefront_checkout_runtime SET enabled=true WHERE singleton;
 payment:=payment||jsonb_build_object('observedAt',clock_timestamp(),'status','REFUNDED',
   'refundDoneCents',amount,'refundItems',jsonb_build_array(jsonb_build_object('status','DONE','cents',amount)));
 PERFORM public.billing_admit_asaas('sandbox',account,'evt_premium_cache_refund','PAYMENT_REFUNDED','pay_premium_cache');
 lease:=public.billing_claim_job('sandbox',account,'payment');
 IF public.billing_apply_fenced_payment('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,payment)<>'applied'
 THEN RAISE EXCEPTION 'PREMIUM_REFUND_NOT_APPLIED'; END IF;
 d:=public.custom_domain_route_snapshot(shop); f:=public.google_feed_access(shop);
 IF (d->>'active')::boolean IS DISTINCT FROM false OR (f->>'allowed')::boolean IS DISTINCT FROM false
 OR (d->>'validUntil')::timestamptz IS DISTINCT FROM now()
 OR (f->>'validUntil')::timestamptz IS DISTINCT FROM now()
 THEN RAISE EXCEPTION 'PREMIUM_REFUND_STILL_AUTHORIZED'; END IF;
 IF has_function_privilege('anon','public.custom_domain_route_snapshot(uuid)','EXECUTE')
 OR has_function_privilege('authenticated','public.custom_domain_route_snapshot(uuid)','EXECUTE')
 OR has_function_privilege('anon','public.google_feed_access(uuid)','EXECUTE')
 OR has_function_privilege('authenticated','public.google_feed_access(uuid)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.custom_domain_route_snapshot(uuid)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.google_feed_access(uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'PREMIUM_RPC_ACL_CHANGED'; END IF;
 RAISE NOTICE 'PASS premium canonical payment, unpaid, tenant, stale DNS, suspension, checkout, refund, cache bound and ACL';
END $premium$;
ROLLBACK;
