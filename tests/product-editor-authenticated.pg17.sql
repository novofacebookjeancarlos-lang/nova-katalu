BEGIN;
-- Runs only on the disposable replay; the calling shell wraps proposal and
-- test in a single transaction and rolls it back. No production records.
DO $setup$
DECLARE actor uuid:=gen_random_uuid(); stranger uuid:=gen_random_uuid();
 shop uuid; other_shop uuid; base_offer uuid; account text; q jsonb; op uuid:=gen_random_uuid();
BEGIN
 UPDATE public.platform_billing_environment SET environment='sandbox' WHERE singleton;
 INSERT INTO billing_private.accounts(environment,account_id,wallet_id)
 VALUES('sandbox','91000000-0000-4000-8000-000000000061','91000000-0000-4000-8000-000000000062')
 ON CONFLICT DO NOTHING;
 SELECT account_id::text INTO STRICT account FROM billing_private.accounts WHERE environment='sandbox';
 INSERT INTO auth.users(id,email,email_confirmed_at)
 VALUES(actor,'hml-product-writer-owner@example.invalid',now()),
 (stranger,'hml-product-writer-other@example.invalid',now());
 shop:=public.commercial_ensure_minimal_store(actor,'hml-product-writer-owner');
 other_shop:=public.commercial_ensure_minimal_store(stranger,'hml-product-writer-other');
 SELECT current_offer_id INTO STRICT base_offer FROM commercial_private.offer_availability WHERE service_code='plan.catalog.base';
 q:=public.commercial_quote_bundle(shop,actor,'sandbox',account,
   jsonb_build_array(jsonb_build_object('offerId',base_offer,'quantity',1)));
 PERFORM public.commercial_accept_bundle(shop,actor,'sandbox',account,(q->>'quoteId')::uuid,op,q->>'quoteHash');
 PERFORM public.commercial_start_trial(shop,actor,op,true);
 PERFORM set_config('hml.actor',actor::text,true);
 PERFORM set_config('hml.other_actor',stranger::text,true);
 PERFORM set_config('hml.shop',shop::text,true);
 PERFORM set_config('hml.other_shop',other_shop::text,true);
 PERFORM set_config('hml.product',gen_random_uuid()::text,true);
 PERFORM set_config('hml.variant',gen_random_uuid()::text,true);
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM set_config('request.jwt.claim.role','authenticated',true);
END $setup$;

SET LOCAL ROLE authenticated;
DO $browser$
DECLARE shop uuid:=current_setting('hml.shop')::uuid; p uuid:=current_setting('hml.product')::uuid;
 v uuid:=current_setting('hml.variant')::uuid; other_shop uuid:=current_setting('hml.other_shop')::uuid;
 lines jsonb:=jsonb_build_array(jsonb_build_object('id',v,'label','Padrão','stock',2,'sku','HML-V'));
BEGIN
 IF current_user<>'authenticated' THEN RAISE EXCEPTION 'Wrong SQL role'; END IF;
 IF has_table_privilege(current_user,'public.products','INSERT,UPDATE,DELETE')
 OR has_table_privilege(current_user,'public.variants','INSERT,UPDATE,DELETE')
 THEN RAISE EXCEPTION 'Direct browser writes unexpectedly open'; END IF;
 PERFORM public.save_catalog_product_cost(shop,p,NULL,'HML produto','Teste',100,ARRAY[]::text[],lines,'HML-P','123456',80,40);
 -- Existing stock stays under the stock authority, not editor payload.
 PERFORM public.save_catalog_product_cost(shop,p,NULL,'HML editado','Teste',200,ARRAY[]::text[],
   jsonb_build_array(jsonb_build_object('id',v,'label','Padrão','stock',999,'sku','HML-V2')),'HML-P2','123456',150,50);
 BEGIN
  PERFORM public.save_catalog_product_cost(other_shop,gen_random_uuid(),NULL,'Cross tenant','',100,ARRAY[]::text[],lines,NULL,NULL,NULL,NULL);
  RAISE EXCEPTION 'Cross-tenant editor accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.save_catalog_product_cost(shop,gen_random_uuid(),NULL,'Invalid price','',100,ARRAY[]::text[],lines,NULL,NULL,120,NULL);
  RAISE EXCEPTION 'Invalid price accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',current_setting('hml.other_actor'),true);
 BEGIN
  PERFORM public.save_catalog_product_cost(other_shop,gen_random_uuid(),NULL,'No rights','',100,ARRAY[]::text[],
   jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'label','Padrão','stock',0)),NULL,NULL,NULL,NULL);
  RAISE EXCEPTION 'Uncontracted editor accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $browser$;
RESET ROLE;
SET CONSTRAINTS ALL IMMEDIATE;
DO $proof$
DECLARE shop uuid:=current_setting('hml.shop')::uuid; p uuid:=current_setting('hml.product')::uuid;
 v uuid:=current_setting('hml.variant')::uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.products x WHERE x.id=p AND x.store_id=shop
  AND x.name='HML editado' AND x.price_cents=200 AND x.sale_price_cents=150 AND x.cost_cents=50 AND x.sku='HML-P2')
 OR NOT EXISTS(SELECT 1 FROM public.variants x WHERE x.id=v AND x.product_id=p AND x.store_id=shop AND x.stock=2 AND x.sku='HML-V2')
 OR (SELECT product_count FROM public.personalized_usage_counters WHERE store_id=shop) IS DISTINCT FROM 1
 OR (SELECT count(*) FROM commercial_private.usage_reservations WHERE store_id=shop AND operation_id=p AND state='committed')<>1
 OR EXISTS(SELECT 1 FROM public.products WHERE store_id=current_setting('hml.other_shop')::uuid)
 THEN RAISE EXCEPTION 'Product editor persistence, stock or quota mismatch'; END IF;
 RAISE NOTICE 'PASS real authenticated SQL role: create/edit, quota, stock, owner isolation and no direct DML';
END $proof$;

DO $retired$
BEGIN
 IF to_regprocedure('public.save_catalog_product_offer(uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer)') IS NOT NULL OR to_regprocedure('public.save_catalog_product_details(uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text)') IS NOT NULL THEN RAISE EXCEPTION 'Obsolete product metadata RPC remains'; END IF;
END $retired$;

ROLLBACK;
