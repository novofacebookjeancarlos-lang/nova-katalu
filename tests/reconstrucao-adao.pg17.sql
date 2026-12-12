-- All identities and offer amounts are synthetic; no actual Asaas grant or charge.
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('10000000-0000-4000-8000-000000000004','rebuild@example.invalid',now());
INSERT INTO billing_private.accounts(environment,account_id,wallet_id)
SELECT environment,'90000000-0000-4000-8000-000000000004',
 '90000000-0000-4000-8000-000000000005'
FROM public.platform_billing_environment WHERE singleton
ON CONFLICT DO NOTHING;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',false);

DO $test$
DECLARE actor uuid:='10000000-0000-4000-8000-000000000004';
 admin uuid:='10000000-0000-4000-8000-000000000003';
 shop uuid; second_shop uuid; account text:='90000000-0000-4000-8000-000000000004';
 env text; catalog jsonb; q jsonb; accepted jsonb; replay jsonb; rights jsonb;
 base uuid; expansion uuid; photo_exp uuid; op uuid:='b0000000-0000-4000-8000-000000000061';
 grant_id uuid; counter integer; n integer; base_units integer; core boolean;
BEGIN
 IF (SELECT id FROM eva_isolated.marker) IS DISTINCT FROM 'synthetic-only'
 THEN RAISE EXCEPTION 'ISOLATED_DATABASE_REQUIRED'; END IF;
 SELECT environment INTO env FROM public.platform_billing_environment WHERE singleton;
 shop:=public.commercial_ensure_minimal_store(actor,'nova-rebuild');
 second_shop:=public.commercial_ensure_minimal_store(actor,'some-other-slug');
 IF shop<>second_shop OR (SELECT onboarding_step FROM public.stores WHERE id=shop)<>1
  OR (SELECT count(*) FROM public.stores WHERE owner_id=actor)<>1
  OR NOT EXISTS(SELECT 1 FROM personalized_private.enforced_stores WHERE store_id=shop)
 THEN RAISE EXCEPTION 'MINIMAL_STORE_NOT_IDEMPOTENT';END IF;
 IF (SELECT count(*) FROM public.products WHERE store_id=shop)<>0
 THEN RAISE EXCEPTION 'STORE_WRONGLY_PREPOPULATED';END IF;
 catalog:=public.commercial_catalog(shop);
 IF jsonb_array_length(catalog)<>9 THEN RAISE EXCEPTION 'UNEXPECTED_CATALOG %',catalog;END IF;
 SELECT product_units INTO STRICT base_units FROM commercial_private.offer_definitions WHERE code='plan.catalog.base';
 core:=base_units=500;
 IF (NOT core AND EXISTS(SELECT 1 FROM jsonb_array_elements(catalog) v
  WHERE v->>'code'='expansion.products.plus100' AND v->>'monthlyUnitCents' IS NOT NULL))
 OR (core AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(catalog) v WHERE v->>'code'='expansion.products.plus100' AND (v->>'monthlyUnitCents')::int=290))
 THEN RAISE EXCEPTION 'EXPANSION_CATALOG_PRICE_INVALID';END IF;
 SELECT current_offer_id INTO STRICT base FROM commercial_private.offer_availability WHERE service_code='plan.catalog.base';
 IF NOT FOUND OR (SELECT unit_cents FROM commercial_private.offers WHERE id=base)<>1490
 THEN RAISE EXCEPTION 'BASE_CATALOG_PRICE_INVALID';END IF;
 IF (SELECT o.unit_cents FROM commercial_private.offers o JOIN commercial_private.offer_availability a ON a.current_offer_id=o.id WHERE a.service_code='plan.storefront.base')<>1990
 THEN RAISE EXCEPTION 'BASE_STOREFRONT_PRICE_INVALID'; END IF;
 BEGIN
  PERFORM public.commercial_control_publish_price(actor,'expansion.products.plus100','test-v1',299,true,true);
  RAISE EXCEPTION 'NON_ADMIN_PRICE_EDIT_ALLOWED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 UPDATE commercial_private.offer_definitions SET status='available'
 WHERE code IN ('expansion.products.plus100','expansion.photos.plus5');
 expansion:=public.commercial_control_publish_price(
  admin,'expansion.products.plus100','sandbox-amount-test-only',299,true,true);
 photo_exp:=public.commercial_control_publish_price(
  admin,'expansion.photos.plus5','sandbox-amount-test-only',199,true,true);
 q:=public.commercial_quote_bundle(shop,actor,env,account,jsonb_build_array(
  jsonb_build_object('offerId',base,'quantity',1),
  jsonb_build_object('offerId',expansion,'quantity',1),
  jsonb_build_object('offerId',photo_exp,'quantity',1)));
 IF (q->>'monthlyTotalCents')::integer<>1988
  OR jsonb_array_length(q->'items')<>3
 THEN RAISE EXCEPTION 'BASKET_SUM_OR_ITEMS_INVALID: %',q;END IF;
 BEGIN
  PERFORM public.commercial_accept_bundle(shop,actor,env,account,
   (q->>'quoteId')::uuid,op,repeat('0',64));
  RAISE EXCEPTION 'QUOTE_HASH_FORGERY_ALLOWED';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM<>'COMMERCIAL_QUOTE_TAMPERED' THEN RAISE;END IF;
 END;
 -- Model the ordinary multi-item path only in this isolated fixture.
 IF env='production' THEN
  UPDATE billing_private.accounts SET production_sales_approved=true
  WHERE environment=env AND account_id=account::uuid AND NOT production_sales_approved;
  IF NOT FOUND THEN RAISE EXCEPTION 'EXPECTED_CLOSED_SYNTHETIC_SALES_GATE'; END IF;
 END IF;
 accepted:=public.commercial_accept_bundle(shop,actor,env,account,
  (q->>'quoteId')::uuid,op,q->>'quoteHash');
 replay:=public.commercial_accept_bundle(shop,actor,env,account,
  (q->>'quoteId')::uuid,op,q->>'quoteHash');
 IF env='production' THEN
  UPDATE billing_private.accounts SET production_sales_approved=false WHERE environment=env AND account_id=account::uuid;
 END IF;
 IF (accepted->>'subscriptionId') IS NULL
  OR (replay->>'reused')::boolean IS DISTINCT FROM true
  OR (accepted->>'operationId') IS DISTINCT FROM (replay->>'operationId')
  OR (SELECT count(*) FROM public.subscriptions WHERE store_id=shop)<>1
  OR (SELECT count(*) FROM public.subscriptions WHERE store_id=shop AND kind<>'plan')<>0
 THEN RAISE EXCEPTION 'SINGLE_SUBSCRIPTION_ACCEPTANCE_FAILED';END IF;
 rights:=commercial_private.rights(shop);
 IF (rights->>'allowed')::boolean IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'UNPAID_STORE_AUTHORIZED';END IF;
 IF public.store_access_allowed(shop) OR public.merchant_paid_access(shop)
 THEN RAISE EXCEPTION 'UNPAID_STORE_PUBLIC_OR_PANEL_AUTHORIZED';END IF;
 BEGIN
  PERFORM personalized_private.current_limits(shop);
  RAISE EXCEPTION 'UNPAID_LIMITS_AVAILABLE';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 grant_id:=public.commercial_control_grant(admin,shop,(q->>'quoteId')::uuid,'courtesy',
  (now() AT TIME ZONE 'America/Sao_Paulo')::date,
  (now() AT TIME ZONE 'America/Sao_Paulo')::date+3,'test courtesy audit case');
 rights:=commercial_private.rights(shop);
 IF (rights->>'allowed')::boolean IS DISTINCT FROM true OR
  (rights->'limits'->>'products')::integer<>base_units+100 OR
  (rights->'limits'->>'photos_per_product')::integer<>10
 THEN RAISE EXCEPTION 'INDEPENDENT_EXPANSION_LIMITS_INVALID %',rights;END IF;
 IF (SELECT product_limit FROM personalized_private.current_limits(shop))<>base_units+100
  OR NOT public.store_access_allowed(shop) OR NOT public.merchant_paid_access(shop)
 THEN RAISE EXCEPTION 'CANONICAL_CONSUMERS_DIVERGE'; END IF;
 IF NOT public.commercial_control_revoke_grant(admin,shop,grant_id,'test admin revoked it')
 THEN RAISE EXCEPTION 'GRANT_REVOCATION_FAILED';END IF;
 IF (commercial_private.rights(shop)->>'allowed')::boolean
 THEN RAISE EXCEPTION 'REVOKED_GRANT_STILL_ACTIVE';END IF;
 IF (SELECT count(*) FROM billing_private.observations)<>0
  OR (SELECT count(*) FROM commercial_private.subscription_items)<>0
  OR (SELECT count(*) FROM commercial_private.coverage)<>0
 THEN RAISE EXCEPTION 'SYNTHETIC_PAYMENT_OR_RIGHT_CREATED'; END IF;
END $test$;
