-- Synthetic tenants only, no paid coverages granted by manual inserts.
INSERT INTO billing_private.accounts(environment,account_id,wallet_id)
 SELECT environment,'90000000-0000-4000-8000-000000000001'::uuid,
 '90000000-0000-4000-8000-000000000002'::uuid
 FROM public.platform_billing_environment WHERE singleton;
INSERT INTO commercial_private.offers(id,service_code,price_version,label,currency,cycle,unit_cents,
 min_quantity,max_quantity,limits,sellable,feature_enabled)
VALUES('a0000000-0000-4000-8000-000000000001','synthetic.service','synthetic-v1',
 'Synthetic tenant-only offer','BRL','MONTHLY',499,1,1,'{"products":1}',false,false);
INSERT INTO commercial_private.offer_availability(service_code,current_offer_id,sales_enabled,feature_enabled)
VALUES('synthetic.service','a0000000-0000-4000-8000-000000000001',true,true);
