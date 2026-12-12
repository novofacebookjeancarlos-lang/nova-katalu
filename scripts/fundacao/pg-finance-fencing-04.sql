-- Fenced provider confirmation, dispute, partial/full reversal and one credit.
CREATE SCHEMA eva_fixture_finance;
CREATE FUNCTION eva_fixture_finance.snapshot(payment text, st text, cents integer, refunded integer DEFAULT NULL, topup boolean DEFAULT false) RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('paymentId',payment,'customer','cus_eva_finance','subscription',CASE WHEN topup THEN NULL ELSE 'sub_eva_finance' END,'externalReference',CASE WHEN topup THEN 'katalu-ai-91000000-0000-4000-8000-000000000005' ELSE NULL END,'currency','BRL','method','PIX','amountCents',cents,'originalAmountCents',cents,'dueDate',current_date,'observedAt',clock_timestamp(),'status',st,'refundDoneCents',refunded,'refundItems',CASE WHEN refunded IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object('status','DONE','cents',refunded)) END)
$$;
CREATE FUNCTION eva_fixture_finance.apply_job(job jsonb,snapshot jsonb) RETURNS text LANGUAGE sql AS $$ SELECT public.billing_apply_fenced_payment('sandbox','91000000-0000-4000-8000-000000000001',(job->>'id')::bigint,(job->>'leaseId')::uuid,snapshot) $$;
GRANT USAGE ON SCHEMA eva_fixture_finance TO service_role;
DO $$ DECLARE n int; BEGIN SELECT count(*) INTO n FROM billing_private.jobs WHERE job_key='evt_eva_race'; IF n<>1 THEN RAISE EXCEPTION 'webhook race persisted % rows',n; END IF; END $$;
-- Expire first worker between two committed transactions (shell).
