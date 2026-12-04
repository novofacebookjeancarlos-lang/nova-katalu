-- Full PG17 fixture, AFTER proposals. Independent test from regression's PGlite.
-- No production endpoints or provider calls.
UPDATE public.platform_billing_environment SET environment='sandbox' WHERE singleton;
INSERT INTO billing_private.accounts(environment,account_id,wallet_id) VALUES('sandbox','91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000002');
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES('91000000-0000-4000-8000-000000000003','eva-finance@example.invalid',now());
INSERT INTO public.stores(id,owner_id,slug,onboarding_step) VALUES('91000000-0000-4000-8000-000000000004','91000000-0000-4000-8000-000000000003','eva-finance',6);
SELECT public.ensure_plan_contract('91000000-0000-4000-8000-000000000004',500);
UPDATE public.subscriptions SET provider_id='sub_eva_finance',customer_ref='cus_eva_finance',provider_environment='sandbox' WHERE store_id='91000000-0000-4000-8000-000000000004' AND kind='plan';
INSERT INTO public.ai_topups(id,store_id,customer_ref,provider_environment,amount_cents) VALUES('91000000-0000-4000-8000-000000000005','91000000-0000-4000-8000-000000000004','cus_eva_finance','sandbox',990);
