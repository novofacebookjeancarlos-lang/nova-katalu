-- Disposable PG17 only. No manual paid grants: a pending plan cannot add a product.
DO $test$
DECLARE target_id uuid := '30000000-0000-4000-8000-000000000099';
BEGIN
 PERFORM set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
 BEGIN
   PERFORM public.commercial_save_catalog_product_atomic(
      '20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',
      target_id,null,'Negative product','none',500,ARRAY[]::text[],
      '[{"label":"Base","stock":0}]'::jsonb,null,null,null,null,
      'b0000000-0000-4000-8000-000000000099',true);
   RAISE EXCEPTION 'COMMERCIAL_UNVERIFIED_PRODUCT_ALLOWED';
 EXCEPTION WHEN OTHERS THEN
   IF SQLERRM<>'COMMERCIAL_ENTITLEMENT_DENIED' THEN RAISE;END IF;
 END;
 IF EXISTS(SELECT 1 FROM public.products p WHERE p.id=target_id)
   OR EXISTS(SELECT 1 FROM commercial_private.usage_reservations
       WHERE operation_id='b0000000-0000-4000-8000-000000000099')
 THEN RAISE EXCEPTION 'COMMERCIAL_DENIED_PRODUCT_LEAK';END IF;
END $test$;
