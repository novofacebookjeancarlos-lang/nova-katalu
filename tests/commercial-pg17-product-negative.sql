-- Disposable PG17 only. No manufactured paid grants: a pending plan cannot reserve product quota.
DO $test$
DECLARE target_id uuid := '30000000-0000-4000-8000-000000000099';
BEGIN
 PERFORM set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
 BEGIN
   -- This private reserve is used by Felipe inside his existing product writer.
   -- Unpaid contracts must fail BEFORE a product or usage row can be written.
   PERFORM commercial_private.reserve_product_creation(
      '20000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000001',
      (SELECT environment FROM public.platform_billing_environment WHERE singleton),
      '90000000-0000-4000-8000-000000000001',
      'b0000000-0000-4000-8000-000000000099',1);
   RAISE EXCEPTION 'COMMERCIAL_UNVERIFIED_RESERVATION_ALLOWED';
 EXCEPTION WHEN OTHERS THEN
   IF SQLERRM<>'COMMERCIAL_ENTITLEMENT_DENIED' THEN RAISE;END IF;
 END;
 IF EXISTS(SELECT 1 FROM public.products p WHERE p.id=target_id)
   OR EXISTS(SELECT 1 FROM commercial_private.usage_reservations
       WHERE operation_id='b0000000-0000-4000-8000-000000000099')
 THEN RAISE EXCEPTION 'COMMERCIAL_DENIED_PRODUCT_LEAK';END IF;
END $test$;
