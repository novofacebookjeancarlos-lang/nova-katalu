-- Seed an offer/quote as trusted setup; no fabricated rights or manually confirmed operation.
INSERT INTO commercial_private.offers(id,service_code,price_version,label,cycle,unit_cents,min_quantity,max_quantity,limits,sellable,feature_enabled)
VALUES('92000000-0000-4000-8000-000000000001','domain','eva-v1','Fixture domain','MONTHLY',499,1,1,'{"domains":1}',true,true);
-- Fixture-only enablement in disposable database. Invoke actual issue_quote, not a fake persisted quote.
UPDATE public.addon_catalog SET public_sale_enabled=true,feature_enabled=true,monthly_cents=499 WHERE kind='domain';
INSERT INTO commercial_private.offer_availability(service_code,current_offer_id,sales_enabled,feature_enabled)
VALUES('domain','92000000-0000-4000-8000-000000000001',true,true);
