BEGIN;
DO $setup$
DECLARE owner uuid:=gen_random_uuid(); other_owner uuid:=gen_random_uuid(); shop uuid; other_shop uuid;
 base uuid; q jsonb; op uuid:=gen_random_uuid(); account uuid:='93000000-0000-4000-8000-000000000071';
BEGIN
 IF (SELECT id FROM eva_isolated.marker) IS DISTINCT FROM 'synthetic-only' THEN RAISE EXCEPTION 'ISOLATED_ONLY';END IF;
 UPDATE public.platform_billing_environment SET environment='sandbox' WHERE singleton;
 INSERT INTO billing_private.accounts(environment,account_id,wallet_id) VALUES('sandbox',account,'93000000-0000-4000-8000-000000000072');
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(owner,'bulk-owner@example.invalid',now()),(other_owner,'bulk-other@example.invalid',now());
 shop:=public.commercial_ensure_minimal_store(owner,'bulk-editor-fixture');
 other_shop:=public.commercial_ensure_minimal_store(other_owner,'bulk-editor-other');
 SELECT current_offer_id INTO STRICT base FROM commercial_private.offer_availability WHERE service_code='plan.storefront.base';
 q:=public.commercial_quote_bundle(shop,owner,'sandbox',account::text,jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1)));
 PERFORM public.commercial_accept_bundle(shop,owner,'sandbox',account::text,(q->>'quoteId')::uuid,op,q->>'quoteHash');
 PERFORM public.commercial_start_trial(shop,owner,op,true);
 SELECT current_offer_id INTO STRICT base FROM commercial_private.offer_availability WHERE service_code='plan.catalog.base';
 q:=public.commercial_quote_bundle(other_shop,other_owner,'sandbox',account::text,jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1)));
 PERFORM public.commercial_accept_bundle(other_shop,other_owner,'sandbox',account::text,(q->>'quoteId')::uuid,gen_random_uuid(),q->>'quoteHash');
 SELECT id INTO STRICT op FROM commercial_private.operations WHERE store_id=other_shop;
 PERFORM public.commercial_start_trial(other_shop,other_owner,op,true);
 PERFORM set_config('bulk.shop',shop::text,true);PERFORM set_config('bulk.other_shop',other_shop::text,true);
 PERFORM set_config('bulk.owner',owner::text,true);PERFORM set_config('bulk.other_owner',other_owner::text,true);
 PERFORM set_config('bulk.p1',gen_random_uuid()::text,true);PERFORM set_config('bulk.p2',gen_random_uuid()::text,true);
 PERFORM set_config('bulk.p3',gen_random_uuid()::text,true);
 PERFORM set_config('bulk.v1',gen_random_uuid()::text,true);PERFORM set_config('bulk.v2',gen_random_uuid()::text,true);PERFORM set_config('bulk.v3',gen_random_uuid()::text,true);
 PERFORM set_config('request.jwt.claim.sub',owner::text,true);PERFORM set_config('request.jwt.claim.role','authenticated',true);
END $setup$;
SET LOCAL ROLE authenticated;
DO $browser$
DECLARE shop uuid:=current_setting('bulk.shop')::uuid; other_shop uuid:=current_setting('bulk.other_shop')::uuid;
 p1 uuid:=current_setting('bulk.p1')::uuid;p2 uuid:=current_setting('bulk.p2')::uuid;p3 uuid:=current_setting('bulk.p3')::uuid;
 v1 uuid:=current_setting('bulk.v1')::uuid;v2 uuid:=current_setting('bulk.v2')::uuid;v3 uuid:=current_setting('bulk.v3')::uuid;
 op uuid; preview jsonb; result jsonb; args jsonb; selected uuid[]:=ARRAY[p1,p2];cat uuid;
BEGIN
 PERFORM public.save_catalog_product_cost(shop,p1,NULL,'Camiseta','Original',10000,ARRAY[]::text[],
 jsonb_build_array(jsonb_build_object('id',v1,'label','P','stock',0),jsonb_build_object('id',v2,'label','G','stock',4,'price_cents',15000)),NULL,NULL,NULL,5000);
 PERFORM public.save_catalog_product_cost(shop,p2,NULL,'Calça','Original',20000,ARRAY[]::text[],
 jsonb_build_array(jsonb_build_object('id',v3,'label','Padrão','stock',0)),NULL,NULL,NULL,NULL);
 IF has_table_privilege('authenticated','public.variants','UPDATE') THEN RAISE EXCEPTION 'BULK_DIRECT_WRITE';END IF;
 BEGIN
  PERFORM 1 FROM commercial_private.product_bulk_receipts LIMIT 1;
  RAISE EXCEPTION 'BULK_RECEIPT_READ_BYPASS';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 op:=gen_random_uuid();args:='{"value":20}';
 preview:=public.merchant_bulk_edit_products(shop,selected,op,'discount_percent',args,false);
 IF preview->>'applied'<>'false' OR (preview->>'affectedProducts')::int<>2 OR (preview->>'affectedVariants')::int<>1
 OR EXISTS(SELECT 1 FROM public.products WHERE id=ANY(selected) AND sale_price_cents IS NOT NULL)
 THEN RAISE EXCEPTION 'BULK_PREVIEW_MUTATED %',preview;END IF;
 result:=public.merchant_bulk_edit_products(shop,selected,op,'discount_percent',args,true,preview->>'token');
 IF result->>'applied'<>'true' OR (SELECT sale_price_cents FROM public.products WHERE id=p1)<>8000
 OR (SELECT sale_price_cents FROM public.products WHERE id=p2)<>16000
 OR (SELECT sale_price_cents FROM public.variants WHERE id=v2)<>12000
 OR (SELECT price_cents FROM public.variants WHERE id=v2)<>15000
 THEN RAISE EXCEPTION 'BULK_VARIANT_PROMOTION_INVALID';END IF;
 IF (public.merchant_bulk_edit_products(shop,selected,op,'discount_percent',args,true,preview->>'token')->>'reused')::boolean IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'BULK_REPLAY_INVALID';END IF;
 BEGIN
  PERFORM public.merchant_bulk_edit_products(shop,selected,op,'discount_percent','{"value":25}',true,preview->>'token');
  RAISE EXCEPTION 'BULK_COLLISION';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 op:=gen_random_uuid();args:='{"value":10}';
 preview:=public.merchant_bulk_edit_products(shop,selected,op,'stock_empty',args,false);
 IF (preview->>'affectedVariants')::int<>2 THEN RAISE EXCEPTION 'BULK_EMPTY_PREVIEW %',preview;END IF;
 PERFORM public.merchant_bulk_edit_products(shop,selected,op,'stock_empty',args,true,preview->>'token');
 IF (SELECT stock FROM public.variants WHERE id=v1)<>10 OR (SELECT stock FROM public.variants WHERE id=v2)<>4 OR (SELECT stock FROM public.variants WHERE id=v3)<>10
 THEN RAISE EXCEPTION 'BULK_EMPTY_STOCK';END IF;
 op:=gen_random_uuid();args:='{"value":3}';
 preview:=public.merchant_bulk_edit_products(shop,ARRAY[p1],op,'stock_delta',args,false);
 PERFORM public.merchant_bulk_edit_products(shop,ARRAY[p1],op,'stock_delta',args,true,preview->>'token');
 PERFORM public.merchant_bulk_edit_products(shop,ARRAY[p1],op,'stock_delta',args,true,preview->>'token');
 IF (SELECT stock FROM public.variants WHERE id=v1)<>13 OR (SELECT stock FROM public.variants WHERE id=v2)<>7 THEN RAISE EXCEPTION 'BULK_STOCK_DUPLICATED';END IF;
 op:=gen_random_uuid();args:='{"width_cm":20,"height_cm":10,"length_cm":30,"weight_kg":0.35,"missingOnly":false}';
 preview:=public.merchant_bulk_edit_products(shop,selected,op,'shipping',args,false);
 PERFORM public.merchant_bulk_edit_products(shop,selected,op,'shipping',args,true,preview->>'token');
 IF (SELECT count(*) FROM public.storefront_shipping_products WHERE store_id=shop AND width_cm=20 AND height_cm=10 AND length_cm=30 AND weight_kg=0.35)<>2
 THEN RAISE EXCEPTION 'BULK_SHIPPING_NOT_PERSISTED';END IF;
 op:=gen_random_uuid();args:='{"width_cm":21,"height_cm":10,"length_cm":30,"weight_kg":0.35,"missingOnly":true}';
 preview:=public.merchant_bulk_edit_products(shop,selected,op,'shipping',args,false);
 IF (preview->>'affectedProducts')::int<>0 THEN RAISE EXCEPTION 'BULK_MISSING_ONLY';END IF;
 op:=gen_random_uuid();args:='{"value":2000}';
 preview:=public.merchant_bulk_edit_products(shop,ARRAY[p1],op,'cost_set',args,false);
 PERFORM public.merchant_bulk_edit_products(shop,ARRAY[p1],op,'cost_set',args,true,preview->>'token');
 IF (SELECT cost_cents FROM public.products WHERE id=p1)<>2000 OR (SELECT cost_cents FROM public.products WHERE id=p2) IS NOT NULL THEN RAISE EXCEPTION 'BULK_SELECTED_ONLY';END IF;
 op:=gen_random_uuid();args:='{"value":5}';
 preview:=public.merchant_bulk_edit_products(shop,ARRAY[p1],op,'stock_delta',args,false);
 PERFORM public.adjust_catalog_stock_with_operation(shop,v1,1,'Outra edição',gen_random_uuid());
 BEGIN
  PERFORM public.merchant_bulk_edit_products(shop,ARRAY[p1],op,'stock_delta',args,true,preview->>'token');
  RAISE EXCEPTION 'BULK_STALE_BYPASS';EXCEPTION WHEN serialization_failure THEN NULL;END;
 BEGIN
  PERFORM public.merchant_bulk_edit_products(shop,selected,gen_random_uuid(),'discount_amount','{"value":999999}',false);
  RAISE EXCEPTION 'BULK_INVALID_DISCOUNT_BYPASS';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 PERFORM set_config('request.jwt.claim.sub',current_setting('bulk.other_owner'),true);
 PERFORM public.save_catalog_product_cost(other_shop,p3,NULL,'Outro produto','',10000,ARRAY[]::text[],
 jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'label','Padrão','stock',0)),NULL,NULL,NULL,NULL);
 BEGIN
  PERFORM public.merchant_bulk_edit_products(other_shop,ARRAY[p3],gen_random_uuid(),'shipping','{"width_cm":20,"height_cm":10,"length_cm":30,"weight_kg":0.35,"missingOnly":false}',false);
  RAISE EXCEPTION 'CATALOG_SHIPPING_BYPASS';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('request.jwt.claim.sub',current_setting('bulk.owner'),true);
 BEGIN
  PERFORM public.merchant_bulk_edit_products(shop,ARRAY[p1,p3],gen_random_uuid(),'discount_percent','{"value":10}',false);
  RAISE EXCEPTION 'BULK_OTHER_PRODUCT_BYPASS';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $browser$;
RESET ROLE;
DO $checkout$
DECLARE shop uuid:=current_setting('bulk.shop')::uuid; p1 uuid:=current_setting('bulk.p1')::uuid;
 v2 uuid:=current_setting('bulk.v2')::uuid; basket jsonb; quote uuid; order_id uuid; request_key uuid:=gen_random_uuid();
 snapshot jsonb; op uuid; preview jsonb;
BEGIN
 IF (SELECT count(*) FROM public.stock_adjustments WHERE store_id=shop AND origin_event_key LIKE 'bulk:%')<>4
 THEN RAISE EXCEPTION 'BULK_STOCK_AUDIT_MISSING';END IF;
 UPDATE public.stores SET published=jsonb_build_object('name','Loja fixture','settings',jsonb_build_object('showPrice',true,'allowPickup',true)),onboarding_step=7 WHERE id=shop;
 SELECT public.public_catalog('bulk-editor-fixture') INTO snapshot;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(snapshot->'products') p CROSS JOIN LATERAL jsonb_array_elements(p->'variants') v
 WHERE v->>'id'=v2::text AND (v->>'price_cents')::int=12000 AND (v->>'regular_price_cents')::int=15000)
 THEN RAISE EXCEPTION 'BULK_PUBLIC_VARIANT_PRICE %',snapshot;END IF;
 UPDATE public.storefront_checkout_runtime SET enabled=true WHERE singleton;
 basket:=jsonb_build_array(jsonb_build_object('variant_id',v2,'quantity',2));
 INSERT INTO public.storefront_shipping_quotes(store_id,request_key,destination_cep,basket,product_total_cents,service_id,service_name,kind,shipping_cents,expires_at)
 VALUES(shop,request_key,'74000000',basket,24000,'pickup','Retirada','pickup',0,now()+interval '15 minutes') RETURNING id INTO quote;
 order_id:=public.start_storefront_checkout_coupon(shop,request_key,'Comprador fixture','fixture@example.invalid','62999999999',basket,quote,'{}'::jsonb,'');
 IF (SELECT total_cents FROM public.orders WHERE id=order_id)<>24000 THEN RAISE EXCEPTION 'BULK_CHECKOUT_PRICE';END IF;
 op:=gen_random_uuid();
 BEGIN
  PERFORM public.merchant_bulk_edit_products(shop,ARRAY[p1],op,'stock_set','{"value":0}',false);
  RAISE EXCEPTION 'BULK_RESERVED_STOCK_BYPASS';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 preview:=public.merchant_bulk_edit_products(shop,ARRAY[p1],gen_random_uuid(),'discount_remove','{}',false);
 op:=gen_random_uuid();
 PERFORM public.merchant_bulk_edit_products(shop,ARRAY[p1],op,'discount_remove','{}',true,preview->>'token');
 IF (SELECT sale_price_cents FROM public.variants WHERE id=v2) IS NOT NULL OR (SELECT price_cents FROM public.variants WHERE id=v2)<>15000 THEN RAISE EXCEPTION 'BULK_DISCOUNT_REMOVE';END IF;
 IF (SELECT total_cents FROM public.orders WHERE id=order_id)<>24000 THEN RAISE EXCEPTION 'BULK_CHANGED_HISTORICAL_ORDER';END IF;
 IF has_function_privilege('anon','public.merchant_bulk_edit_products(uuid,uuid[],uuid,text,jsonb,boolean,text)','EXECUTE') THEN RAISE EXCEPTION 'BULK_PUBLIC_EXECUTE';END IF;
 RAISE NOTICE 'PASS bulk selection, percentage and variant promotion, empty stock, idempotent adjustment, stale preview, dimensions, real checkout price, reservations, tenant and plan isolation';
END $checkout$;
ROLLBACK;
