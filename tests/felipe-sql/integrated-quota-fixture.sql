-- Synthetic PostgreSQL 17 UNIT fixture. This simulates paid terms ONLY for
-- one-product quota concurrency; never represents verified Asaas evidence.
-- Live financial entitlement remains gated by Roberto+Adão integrated tests.
\set ON_ERROR_STOP on
INSERT INTO billing_private.accounts(environment,account_id,wallet_id)
SELECT environment,'95000000-0000-4000-8000-000000000001','95000000-0000-4000-8000-000000000002'
FROM public.platform_billing_environment WHERE singleton;
UPDATE public.subscriptions s
 SET status='active',
     paid_until=(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date + 30,
     provider_environment=(SELECT environment FROM public.platform_billing_environment WHERE singleton),
     canceled_at=NULL
 WHERE s.store_id='20000000-0000-4000-8000-000000000001' AND s.kind='plan';
-- The synthetic billing_state() authority demands a *paid* billing charge even
-- in a one-slot quota test; never bypass or replace that entitlement predicate.
-- This row is in a networkless disposable fixture, not an Asaas observation.
UPDATE public.billing_charges SET status='paid',due_on=current_date
 WHERE store_id='20000000-0000-4000-8000-000000000001'
   AND provider_payment_id='pay_eva_fixture';
INSERT INTO public.personalized_contract_terms(
 id,contract_id,store_id,kind,revision,price_table_version,effective_from,sales_mode,
 max_products,max_photos_per_product,base_cents,monthly_cents
) SELECT '95000000-0000-4000-8000-000000000003',s.id,s.store_id,'plan',1,
 'synthetic-quota-only',(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date,
 st.sales_mode,2,10,1990,1990
FROM public.subscriptions s JOIN public.stores st ON st.id=s.store_id
WHERE s.store_id='20000000-0000-4000-8000-000000000001' AND s.kind='plan';
INSERT INTO public.personalized_contract_state(contract_id,store_id,active_terms_id)
 SELECT s.id,s.store_id,'95000000-0000-4000-8000-000000000003'
 FROM public.subscriptions s WHERE s.store_id='20000000-0000-4000-8000-000000000001'
  AND s.kind='plan';
SELECT personalized_private.initialize_catalog_usage('20000000-0000-4000-8000-000000000001',false);
DO $test$
BEGIN
 IF (SELECT count(*) FROM public.personalized_usage_counters
       WHERE store_id='20000000-0000-4000-8000-000000000001'
       AND initialized_at IS NOT NULL AND product_count=1)<>1
 THEN RAISE EXCEPTION 'SYNTHETIC_COUNTER_NOT_INITIALIZED'; END IF;
 IF has_function_privilege('service_role',
  'public.commercial_save_catalog_product_atomic(uuid,uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,uuid,boolean)',
  'EXECUTE') THEN RAISE EXCEPTION 'DUPLICATE_ADAO_ATOMIC_WRITER_STILL_EXECUTABLE'; END IF;
END $test$;
