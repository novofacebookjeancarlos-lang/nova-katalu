-- Seed an offer/quote as trusted setup; no fabricated rights or manually confirmed operation.
INSERT INTO commercial_private.offers(id,service_code,price_version,label,cycle,unit_cents,min_quantity,max_quantity,limits,sellable,feature_enabled)
VALUES('92000000-0000-4000-8000-000000000001','domain','eva-v1','Fixture domain','MONTHLY',499,1,1,'{"domains":1}',true,true);
INSERT INTO commercial_private.quotes(id,store_id,actor_id,offer_id,service_code,price_version,environment,account_id,currency,cycle,quantity,unit_cents,total_cents,limits,issued_on,expires_on)
VALUES('92000000-0000-4000-8000-000000000002','91000000-0000-4000-8000-000000000004','91000000-0000-4000-8000-000000000003','92000000-0000-4000-8000-000000000001','domain','eva-v1','sandbox','91000000-0000-4000-8000-000000000001','BRL','MONTHLY',1,499,499,'{"domains":1}',current_date,current_date+1);
-- If the availability authority is absent, do NOT fabricate a table to make the test pass.
-- Exercise commercial_accept_quote itself and record the database exception.
