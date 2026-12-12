-- Merchant Mercado Pago inbox. Real PostgreSQL 17; no provider network,
-- no synthetic financial grant and no real Pix/card charge.
-- Signed HTTP requests are independently covered by Node HMAC tests.
SELECT set_config('request.jwt.claim.role','service_role',false);
DO $mp$
DECLARE a bigint;b bigint;prod bigint;other_shop bigint;claim_row record;
BEGIN
 IF public.storefront_mp_schema_marker()<>'felipe-mp-durable-v3'
 THEN RAISE EXCEPTION 'FELIPE_MP_DURABLE_SCHEMA_MISSING';END IF;
 IF has_function_privilege('authenticated',
   'public.storefront_mp_enqueue(text,text,text,text)','EXECUTE')
 THEN RAISE EXCEPTION 'FELIPE_MP_INBOX_MERCHANT_WRITE_OPEN';END IF;
 a:=public.storefront_mp_enqueue('sandbox','12345','98765',repeat('a',64));
 b:=public.storefront_mp_enqueue('sandbox','12345','98765',repeat('a',64));
 IF a IS DISTINCT FROM b THEN RAISE EXCEPTION 'FELIPE_MP_DUPLICATE_DELIVERY';END IF;
 prod:=public.storefront_mp_enqueue('production','12345','98765',repeat('a',64));
 other_shop:=public.storefront_mp_enqueue('sandbox','54321','98765',repeat('a',64));
 IF prod=a OR other_shop=a OR prod=other_shop
 THEN RAISE EXCEPTION 'FELIPE_MP_ENVIRONMENT_OR_ACCOUNT_LEAK';END IF;
 IF (SELECT count(*) FROM public.storefront_mp_inbox WHERE id IN (a,prod,other_shop))<>3
 THEN RAISE EXCEPTION 'FELIPE_MP_INBOX_DUPLICATED_RECORD';END IF;
 BEGIN
  PERFORM public.storefront_mp_enqueue('sandbox','12345','11111',repeat('a',64));
  RAISE EXCEPTION 'FELIPE_MP_DELIVERY_HASH_TAMPERED';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM='FELIPE_MP_DELIVERY_HASH_TAMPERED' THEN RAISE;END IF;
 END;
 SELECT id,lease_token INTO claim_row FROM public.storefront_mp_claim(1) LIMIT 1;
 IF claim_row.id IS NULL OR claim_row.lease_token IS NULL
 THEN RAISE EXCEPTION 'FELIPE_MP_INBOX_DURABLE_CLAIM_MISSING';END IF;
 IF (SELECT state FROM public.storefront_mp_inbox WHERE id=claim_row.id)<>'processing'
 THEN RAISE EXCEPTION 'FELIPE_MP_INBOX_FENCE_NOT_SET';END IF;
 IF public.storefront_mp_enqueue('sandbox','12345','98765',repeat('a',64))<>a
 THEN RAISE EXCEPTION 'FELIPE_MP_ACK_REPLAY_NOT_STABLE';END IF;
END $mp$;
