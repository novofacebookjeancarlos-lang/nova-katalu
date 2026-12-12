-- No synthetic rights granted: unpaid pending subscriptions test only cardinality.
INSERT INTO public.subscriptions(store_id,kind,monthly_cents,provider_environment,cycle,currency,
 status,first_due_on,billing_anchor_day,customer_ref)
SELECT '20000000-0000-4000-8000-000000000001','domain',499,environment,'MONTHLY','BRL',
 'pending',DATE '2027-01-03',3,'cus_synthetic'
FROM public.platform_billing_environment WHERE singleton;
INSERT INTO public.subscriptions(store_id,kind,monthly_cents,provider_environment,cycle,currency,
 status,first_due_on,billing_anchor_day,customer_ref)
SELECT '20000000-0000-4000-8000-000000000001','google_feed',899,environment,'MONTHLY','BRL',
 'pending',DATE '2027-01-17',17,'cus_synthetic'
FROM public.platform_billing_environment WHERE singleton;
DO $$
BEGIN
 IF (SELECT count(*) FROM public.subscriptions WHERE store_id='20000000-0000-4000-8000-000000000001')<>3
 THEN RAISE EXCEPTION 'MULTI_CONTRACTS_INVARIANT';END IF;
 BEGIN
  INSERT INTO public.subscriptions(store_id,kind,monthly_cents,provider_environment,cycle,currency,
   status,first_due_on,billing_anchor_day,customer_ref)
  SELECT '20000000-0000-4000-8000-000000000001','domain',499,environment,'MONTHLY','BRL',
   'pending',DATE '2027-01-03',3,'cus_synthetic'
  FROM public.platform_billing_environment WHERE singleton;
  RAISE EXCEPTION 'DUPLICATE_ADDON_NOT_BLOCKED';
 EXCEPTION WHEN unique_violation THEN NULL; END;
END $$;
