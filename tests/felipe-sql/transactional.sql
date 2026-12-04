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

INSERT INTO public.variants(id,store_id,product_id,label,stock)
VALUES('40000000-0000-4000-8000-000000000002',
 '20000000-0000-4000-8000-000000000001',
 '30000000-0000-4000-8000-000000000001','Commerce variant',10);
INSERT INTO public.orders(id,store_id,channel,status,buyer,total_cents,items,request_id)
VALUES
('a0000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','online','pending','Buyer A',3000,
 '[{"variant":"40000000-0000-4000-8000-000000000001","quantity":1}]','b0000000-0000-4000-8000-000000000001'),
('a0000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','online','pending','Buyer B',3000,
 '[{"variant":"40000000-0000-4000-8000-000000000001","quantity":1}]','b0000000-0000-4000-8000-000000000002'),
('a0000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001','online','pending','Buyer C',6000,
 '[{"variant":"40000000-0000-4000-8000-000000000002","quantity":1},{"variant":"40000000-0000-4000-8000-000000000002","quantity":1}]',
 'b0000000-0000-4000-8000-000000000003'),
('a0000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000001','amazon','pending','External buyer',3000,
 '[{"variant":"40000000-0000-4000-8000-000000000002","quantity":1}]','b0000000-0000-4000-8000-000000000004');
-- External orders require explicit account and provider order ID; no ghost listing.
-- Update the just-created test order within its own transaction.
UPDATE public.orders SET channel_account_id='amazon-test-account',external_order_id='AMZN-0001'
 WHERE id='a0000000-0000-4000-8000-000000000004';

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

SELECT 'FELIPE_PG17_ASSERTIONS_PASS';
