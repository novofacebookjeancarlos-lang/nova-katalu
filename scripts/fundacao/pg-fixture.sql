INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('10000000-0000-4000-8000-000000000001','a@example.invalid',now()),
 ('10000000-0000-4000-8000-000000000002','b@example.invalid',now()),
 ('10000000-0000-4000-8000-000000000003','admin@example.invalid',now());
INSERT INTO auth.sessions VALUES('60000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000003');
INSERT INTO auth.identities VALUES('70000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','synthetic');
INSERT INTO public.stores(id,owner_id,slug,draft,onboarding_step) VALUES
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','eva-a','{"name":"EVA A","layout":"editorial"}',6),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','eva-b','{}',1);
INSERT INTO public.subscriptions(store_id,provider_id,provider_environment) VALUES('20000000-0000-4000-8000-000000000001','sub_eva_fixture','production');
INSERT INTO public.products(id,store_id,name,price_cents,visible,photos) VALUES
 ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','EVA product',3000,true,ARRAY['https://example.invalid/vitrina-media/fixture.webp']);
INSERT INTO public.variants(id,store_id,product_id,label,stock) VALUES
 ('40000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','Fixture',1);
INSERT INTO public.billing_charges(provider_payment_id,store_id,amount_cents,due_on,status,observed_at,entitlement_id)
 SELECT 'pay_eva_fixture',store_id,monthly_cents,current_date,'pending',now(),id FROM public.subscriptions WHERE store_id='20000000-0000-4000-8000-000000000001' AND kind='plan';
INSERT INTO public.orders(store_id,channel,status,buyer,total_cents,items,request_id) VALUES
 ('20000000-0000-4000-8000-000000000001','whatsapp','requested','Fixture buyer',3000,'[]','50000000-0000-4000-8000-000000000001');
INSERT INTO public.platform_admins(user_id) VALUES('10000000-0000-4000-8000-000000000003');
