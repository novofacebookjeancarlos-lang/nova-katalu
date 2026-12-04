-- Runs exclusively in synthetic PG17 container seeded with Eva's 104 historical migrations.
\set ON_ERROR_STOP on
DO $assert$
BEGIN
 IF (SELECT public.storefront_mp_schema_marker()) <> 'felipe-mp-durable-v3'
 THEN RAISE EXCEPTION 'MP release marker missing'; END IF;
 IF has_function_privilege('anon','public.storefront_mp_enqueue(text,text,text,text)','EXECUTE')
   OR has_function_privilege('authenticated','public.storefront_mp_apply_verified(bigint,uuid,text,text,text,uuid,uuid,integer,timestamptz,text,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'MP private RPC leaked'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.commerce_channels WHERE code='amazon')
 THEN RAISE EXCEPTION 'Dynamic channel missing'; END IF;
END $assert$;

-- Structural guarantees of all three formerly direct stock writers.
DO $stock_writers$
DECLARE product_fn text;erp_fn text;ai_fn text; older_wrapper text;
BEGIN
  product_fn:=pg_get_functiondef(
     'public.save_catalog_product(uuid,uuid,uuid,text,text,integer,text[],jsonb)'::regprocedure);
  erp_fn:=pg_get_functiondef(
     'public.bling_apply_product_snapshot(uuid,uuid,text,text,integer,boolean,integer,integer,timestamptz)'::regprocedure);
  ai_fn:=pg_get_functiondef('public.ai_apply_creation(uuid,uuid,uuid)'::regprocedure);
  IF product_fn !~ 'commerce_apply_stock_operation'
     OR product_fn !~ 'commercial_commit_product_usage'
     OR product_fn ~* 'stock[[:space:]]*=[[:space:]]*excluded[.]stock'
     OR erp_fn !~ 'commerce_apply_stock_operation'
     OR erp_fn ~* 'update[[:space:]]+public[.]variants[[:space:]]+v[[:space:]]+set[[:space:]]+stock'
     OR ai_fn !~ 'commerce_apply_stock_operation'
     OR ai_fn ~* 'update[[:space:]]+public[.]variants[[:space:]]+set[[:space:]]+stock'
  THEN RAISE EXCEPTION 'Uncentralized legacy stock writer remains'; END IF;
  -- AI may not lock a variant or a WhatsApp order ahead of the store:
  -- checkout takes store first. Check both paths before PG17 races.
  IF position('perform 1 from public.stores where id=shop and owner_id=actor for update' in ai_fn)=0
     OR position('perform 1 from public.stores where id=shop and owner_id=actor for update' in ai_fn)>
        position('select * into variant_row from public.variants' in ai_fn)
  THEN RAISE EXCEPTION 'AI lock order inverts checkout'; END IF;
  IF to_regprocedure('public.commercial_save_catalog_product_cost(uuid,uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,uuid,uuid)') IS NOT NULL
     AND has_function_privilege('service_role',
       'public.commercial_save_catalog_product_cost(uuid,uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,uuid,uuid)','EXECUTE')
  THEN RAISE EXCEPTION 'Adão outer wrapper still allows double reservation'; END IF;
  IF has_function_privilege('authenticated',
    'public.commerce_reserve_product_creation(uuid,uuid,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Usage reservation must not be directly exposed to merchant'; END IF;
END $stock_writers$;

INSERT INTO public.variants(id,store_id,product_id,label,stock)
VALUES('40000000-0000-4000-8000-000000000002',
 '20000000-0000-4000-8000-000000000001',
 '30000000-0000-4000-8000-000000000001','Commerce variant',10);
INSERT INTO public.orders(id,store_id,channel,status,buyer,total_cents,items,request_id,channel_account_id,external_order_id)
VALUES
('a0000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','online','pending','Buyer A',3000,
 '[{"variant":"40000000-0000-4000-8000-000000000001","quantity":1}]','b0000000-0000-4000-8000-000000000001',NULL,NULL),
('a0000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','online','pending','Buyer B',3000,
 '[{"variant":"40000000-0000-4000-8000-000000000001","quantity":1}]','b0000000-0000-4000-8000-000000000002',NULL,NULL),
('a0000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001','online','pending','Buyer C',6000,
 '[{"variant":"40000000-0000-4000-8000-000000000002","quantity":1},{"variant":"40000000-0000-4000-8000-000000000002","quantity":1}]',
 'b0000000-0000-4000-8000-000000000003',NULL,NULL),
('a0000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000001','amazon','pending','External buyer',3000,
 '[{"variant":"40000000-0000-4000-8000-000000000002","quantity":1}]','b0000000-0000-4000-8000-000000000004','amazon-test-account','AMZN-0001');
DO $assert$
DECLARE before_stock integer; res text; bad boolean;
BEGIN
 SELECT stock INTO before_stock FROM public.variants
 WHERE id='40000000-0000-4000-8000-000000000002';
 res:=public.commerce_apply_stock_operation(
 '20000000-0000-4000-8000-000000000001','online','commerce:duplicate-variants',
 'sale','[{"variant_id":"40000000-0000-4000-8000-000000000002","quantity":1},{"variant_id":"40000000-0000-4000-8000-000000000002","quantity":1}]',
 'a0000000-0000-4000-8000-000000000003');
 IF res <> 'applied' THEN RAISE EXCEPTION 'Sale did not apply: %',res; END IF;
 IF (SELECT stock FROM public.variants WHERE id='40000000-0000-4000-8000-000000000002')<>before_stock-2
 THEN RAISE EXCEPTION 'Duplicate SKU line quantity mismatch'; END IF;
 res:=public.commerce_apply_stock_operation(
 '20000000-0000-4000-8000-000000000001','online','commerce:duplicate-variants',
 'sale','[{"variant_id":"40000000-0000-4000-8000-000000000002","quantity":1},{"variant_id":"40000000-0000-4000-8000-000000000002","quantity":1}]',
 'a0000000-0000-4000-8000-000000000003');
 IF res<>'applied' THEN RAISE EXCEPTION 'Idempotent replay failed'; END IF;
 IF (SELECT stock FROM public.variants WHERE id='40000000-0000-4000-8000-000000000002')<>before_stock-2
 THEN RAISE EXCEPTION 'Double sale debit'; END IF;
 bad:=false;
 BEGIN
  PERFORM public.commerce_apply_stock_operation(
  '20000000-0000-4000-8000-000000000001','online','commerce:second-key-same-sale',
  'sale','[{"variant_id":"40000000-0000-4000-8000-000000000002","quantity":2}]',
  'a0000000-0000-4000-8000-000000000003');
 EXCEPTION WHEN unique_violation THEN bad:=true; END;
 IF NOT bad THEN RAISE EXCEPTION 'Economic sale identity not guarded'; END IF;
 bad:=false;
 BEGIN
  PERFORM public.commerce_apply_stock_operation(
  '20000000-0000-4000-8000-000000000002','online','commerce:tenant-boundary',
  'sale','[{"variant_id":"40000000-0000-4000-8000-000000000002","quantity":1}]',
  NULL);
 EXCEPTION WHEN others THEN bad:=true; END;
 IF NOT bad THEN RAISE EXCEPTION 'Cross-tenant stock mutation not denied'; END IF;
END $assert$;

-- Broker has only its own seller's dummy credential; no real provider calls.
INSERT INTO public.commerce_connections(store_id,provider,encrypted_access,encrypted_refresh,
 expires_at,environment,provider_user_id)
VALUES('20000000-0000-4000-8000-000000000001','mercadopago',
 'fake-token','fake-refresh',clock_timestamp()+interval '1 hour','sandbox','12345');
INSERT INTO public.storefront_payment_attempts(order_id,store_id,payment_mode,
 preference_id,checkout_url,creation_started_at)
VALUES('a0000000-0000-4000-8000-000000000003',
 '20000000-0000-4000-8000-000000000001','pro',
 'TEST_PREF_C','https://example.invalid/checkout',clock_timestamp());

DO $assert$
DECLARE j public.storefront_mp_inbox%rowtype; result text;
BEGIN
 -- First payment is the economically effective one (stock already sold once).
 UPDATE public.orders SET payment_status='paid',
    status='paid',payment_reference='77777',stock_debited_at=clock_timestamp()
 WHERE id='a0000000-0000-4000-8000-000000000003';
 PERFORM public.storefront_mp_enqueue('sandbox','12345','88888',repeat('a',64));
 SELECT * INTO j FROM public.storefront_mp_claim(1);
 IF j.payment_id<>'88888' THEN RAISE EXCEPTION 'Wrong payment claim'; END IF;
 IF NOT public.storefront_mp_bind_payment(j.id,j.lease_token,
 '20000000-0000-4000-8000-000000000001',
 'a0000000-0000-4000-8000-000000000003','88888','pro')
 THEN RAISE EXCEPTION 'Payment proof binding failed'; END IF;
 result:=public.storefront_mp_apply_verified(j.id,j.lease_token,'sandbox','12345','88888',
 '20000000-0000-4000-8000-000000000001',
 'a0000000-0000-4000-8000-000000000003',6000,clock_timestamp(),
 'partially_refunded','mp:synthetic-88888',
 '[{"id":"ref_one","amountCents":1000,"status":"approved"}]');
 IF result NOT IN ('extra_payment_needs_review','extra_payment_needs_refund')
 THEN RAISE EXCEPTION 'Partial extra charged over primary: %',result; END IF;
 IF (SELECT payment_reference FROM public.orders WHERE id='a0000000-0000-4000-8000-000000000003')<>'77777'
 THEN RAISE EXCEPTION 'Primary payment changed'; END IF;
 IF (SELECT stock FROM public.variants WHERE id='40000000-0000-4000-8000-000000000002')<>8
 THEN RAISE EXCEPTION 'Extra payment debited stock'; END IF;
 IF (SELECT count(*) FROM public.storefront_refund_events WHERE provider_payment_id='88888')<>1
 THEN RAISE EXCEPTION 'Partial refund missing'; END IF;
 IF (SELECT count(*) FROM public.storefront_mp_observations WHERE payment_id='88888')<>1
 THEN RAISE EXCEPTION 'Immutable provider observation missing'; END IF;
END $assert$;


-- Owner-only operational edits and client retries in the actual isolated schema.
INSERT INTO auth.sessions(id,user_id)
VALUES('60000000-0000-4000-8000-000000000001',
 '10000000-0000-4000-8000-000000000001');
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
SELECT set_config('request.jwt.claim.session_id','60000000-0000-4000-8000-000000000001',false);
SELECT set_config('request.jwt.claim.aal','aal2',false);
UPDATE public.stores SET sales_mode='storefront'
WHERE id='20000000-0000-4000-8000-000000000001';

DO $assert$
DECLARE before_stock integer; after_stock integer; draft_before jsonb;
 saved jsonb; conflict_seen boolean; result text;
BEGIN
 -- Same economic identity cannot apply a manual adjustment twice.
 SELECT stock INTO before_stock FROM public.variants WHERE
  id='40000000-0000-4000-8000-000000000002';
 after_stock:=public.adjust_catalog_stock_with_operation(
 '20000000-0000-4000-8000-000000000001',
 '40000000-0000-4000-8000-000000000002',3,'Compra de reposição',
 'd0000000-0000-4000-8000-000000000003');
 IF after_stock<>before_stock+3 THEN RAISE EXCEPTION 'Manual stock adjustment failed'; END IF;
 after_stock:=public.adjust_catalog_stock_with_operation(
 '20000000-0000-4000-8000-000000000001',
 '40000000-0000-4000-8000-000000000002',3,'Compra de reposição',
 'd0000000-0000-4000-8000-000000000003');
 IF after_stock<>before_stock+3 THEN RAISE EXCEPTION 'Manual retry duplicated stock'; END IF;
 IF (SELECT count(*) FROM public.stock_adjustments WHERE
   origin_event_key='manual:d0000000-0000-4000-8000-000000000003')<>1
 THEN RAISE EXCEPTION 'Manual stock not audited once'; END IF;

 SELECT draft INTO draft_before FROM public.stores
  WHERE id='20000000-0000-4000-8000-000000000001';
 saved:=public.save_store_theme_patch('20000000-0000-4000-8000-000000000001',
  draft_before,'{"name":"EVA A atualizada"}',6);
 IF saved->'draft'->>'name'<>'EVA A atualizada'
 THEN RAISE EXCEPTION 'Theme patch not committed'; END IF;
 -- Shipping updates operational fields but cannot publish a pending banner.
 PERFORM public.save_store_shipping_settings_cas('20000000-0000-4000-8000-000000000001',
    '74000000',true,'',false);
 IF (SELECT draft->'settings'->>'originPostalCode' FROM public.stores
    WHERE id='20000000-0000-4000-8000-000000000001')<>'74000000'
 THEN RAISE EXCEPTION 'Shipping not persisted'; END IF;
 IF (SELECT draft->>'name' FROM public.stores
    WHERE id='20000000-0000-4000-8000-000000000001')<>'EVA A atualizada'
 THEN RAISE EXCEPTION 'Shipping clobbered theme'; END IF;
 -- Stale tabs must never silently rewrite the new pickup/CEP choice.
 conflict_seen:=false;
 BEGIN
   PERFORM public.save_store_shipping_settings_cas(
      '20000000-0000-4000-8000-000000000001','74000001',false,'',false);
 EXCEPTION WHEN others THEN
   conflict_seen:=position('STORE_CONCURRENT_EDIT' IN SQLERRM)>0;
 END;
 IF NOT conflict_seen OR (SELECT draft->'settings'->>'originPostalCode'
     FROM public.stores WHERE id='20000000-0000-4000-8000-000000000001')<>'74000000'
 THEN RAISE EXCEPTION 'Shipping CAS accepted stale update'; END IF;
 -- Shop A cannot lock or edit any of shop B's logistics settings.
 conflict_seen:=false;
 BEGIN
   PERFORM public.save_store_shipping_settings_cas(
      '20000000-0000-4000-8000-000000000002','74000000',true,'',false);
 EXCEPTION WHEN others THEN conflict_seen:=true; END;
 IF NOT conflict_seen THEN RAISE EXCEPTION 'Foreign tenant shipping edit accepted'; END IF;
 conflict_seen:=false;
 BEGIN
  PERFORM public.save_store_theme_patch(
    '20000000-0000-4000-8000-000000000001',
    draft_before,'{"name":"Stale overwritten name"}',6);
 EXCEPTION WHEN others THEN
  conflict_seen:=position('STORE_CONCURRENT_EDIT' IN SQLERRM)>0;
 END;
 IF NOT conflict_seen THEN RAISE EXCEPTION 'Lost-update conflict accepted'; END IF;
 -- Unrelated appearance patch with earlier snapshot may merge after shipping edit.
 saved:=public.save_store_theme_patch('20000000-0000-4000-8000-000000000001',
  draft_before,'{"segment":"Moda"}',6);
 IF saved->'draft'->>'segment'<>'Moda' OR
    saved->'draft'->'settings'->>'originPostalCode'<>'74000000'
 THEN RAISE EXCEPTION 'Disjoint theme/shipping conflict not merged'; END IF;

 IF NOT public.storefront_verify_owner_session(
  '20000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  '60000000-0000-4000-8000-000000000001')
 THEN RAISE EXCEPTION 'Live owner session rejected'; END IF;
 DELETE FROM auth.sessions WHERE id='60000000-0000-4000-8000-000000000001';
 IF public.storefront_verify_owner_session(
  '20000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  '60000000-0000-4000-8000-000000000001')
 THEN RAISE EXCEPTION 'Revoked session still accepted'; END IF;
END $assert$;

-- Real owner edit after two units were already sold: the old snapshot must not
-- restore them. This invokes the actual legacy RPC that product form wrappers use.
DO $stale_metadata$
DECLARE p public.products%rowtype; old_balance integer; after_balance integer; options jsonb;
BEGIN
  PERFORM set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
  SELECT * INTO p FROM public.products
    WHERE store_id='20000000-0000-4000-8000-000000000001'
      AND id='30000000-0000-4000-8000-000000000001';
  SELECT stock INTO old_balance FROM public.variants
    WHERE id='40000000-0000-4000-8000-000000000002';
  IF old_balance<>11 THEN RAISE EXCEPTION 'Sale and subsequent restock setup changed: %',old_balance; END IF;
  SELECT jsonb_agg(jsonb_build_object(
    'id',v.id,'label',v.label,'stock',
       case when v.id='40000000-0000-4000-8000-000000000002' then old_balance+2 else v.stock end,
    'price_cents',v.price_cents,'photo',v.photo,'attributes',v.attributes
  )) INTO options FROM public.variants v WHERE v.product_id=p.id AND v.store_id=p.store_id;
  PERFORM public.save_catalog_product(p.store_id,p.id,p.category_id,
    'Nome atualizado sem restaurar vendas',p.description,p.price_cents,p.photos,options);
  SELECT stock INTO after_balance FROM public.variants
    WHERE id='40000000-0000-4000-8000-000000000002';
  IF after_balance<>old_balance THEN
    RAISE EXCEPTION 'Editing metadata restored sold stock: % -> %',old_balance,after_balance;
  END IF;
  IF (SELECT name FROM public.products WHERE id=p.id)<>'Nome atualizado sem restaurar vendas'
  THEN RAISE EXCEPTION 'Metadata update failed'; END IF;
END $stale_metadata$;

SELECT 'FELIPE_PG17_ASSERTIONS_PASS';
