import test from "node:test";
import {PGlite} from "@electric-sql/pglite";
import {pgcrypto} from "@electric-sql/pglite/contrib/pgcrypto";
import {readFileSync,readdirSync} from "node:fs";
test("resale payment activates exactly one unrestricted-in-time license and revokes on refund",async()=>{
const db=new PGlite({extensions:{pgcrypto}});
let stage="bootstrap";
try{
 await db.exec(readFileSync("scripts/fundacao/pg-bootstrap.sql","utf8"));
 await db.exec("CREATE TABLE auth.mfa_factors(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users(id),factor_type text,status text); ALTER TABLE auth.sessions ADD COLUMN aal text, ADD COLUMN factor_id uuid, ADD COLUMN not_after timestamptz;");
 for(const file of readdirSync("supabase/migrations").filter(x=>x.endsWith(".sql")).sort()) {
  stage=file;
  await db.exec(readFileSync("supabase/migrations/"+file,"utf8"));
 }

 stage="resale transaction";
 await db.exec(`
  UPDATE public.platform_billing_environment SET environment='sandbox' WHERE singleton;
  INSERT INTO billing_private.accounts(environment,account_id,wallet_id)
    VALUES('sandbox','10000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000004');
  INSERT INTO auth.users(id,email,email_confirmed_at)
    VALUES('10000000-0000-4000-8000-000000000001','resale-fixture@example.invalid',now());
  SELECT public.commercial_set_store_identity('10000000-0000-4000-8000-000000000001','Resale Fixture','resale-fixture');
  INSERT INTO public.resale_lifetime_orders(id,store_id,owner_id,mode,amount_cents,environment,account_id,customer_id,payment_claimed)
   SELECT '10000000-0000-4000-8000-000000000005',id,owner_id,'catalog',7990,'sandbox',
     '10000000-0000-4000-8000-000000000003','cus_fixture',true FROM public.stores WHERE slug='resale-fixture';
  DO $$
  DECLARE r public.resale_lifetime_orders%ROWTYPE; result text; rights jsonb; job jsonb;
  BEGIN
    SELECT * INTO STRICT r FROM public.resale_lifetime_orders;
    result:=public.resale_settle_lifetime(r.id,'pay_fixture',r.environment,r.account_id,r.customer_id,7990,r.due_on,'pending');
    IF result <> 'pending' OR commercial_private.rights(r.store_id)->>'allowed' <> 'false' THEN RAISE EXCEPTION 'Pending activated access'; END IF;
    BEGIN
      PERFORM public.resale_settle_lifetime(r.id,'pay_fixture',r.environment,r.account_id,r.customer_id,9700,r.due_on,'paid');
      RAISE EXCEPTION 'Mismatched amount accepted';
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM <> 'RESALE_PAYMENT_MISMATCH' THEN RAISE; END IF;
    END;
    PERFORM public.billing_admit_asaas(r.environment,r.account_id,'fixture_received','PAYMENT_RECEIVED','pay_fixture');
    SELECT public.billing_claim_job(r.environment,r.account_id,'payment') INTO job;
    result:=public.resale_settle_fenced_lifetime(r.id,'pay_fixture',r.environment,r.account_id,r.customer_id,7990,r.due_on,'paid',
      (job->>'id')::bigint,(job->>'leaseId')::uuid);
    IF NOT EXISTS(SELECT 1 FROM billing_private.jobs WHERE id=(job->>'id')::bigint AND state='done') THEN
      RAISE EXCEPTION 'Worker did not finish the event';
    END IF;
    rights:=commercial_private.rights(r.store_id);
    IF result <> 'paid' OR rights->>'source' <> 'lifetime' OR rights->>'mode' <> 'catalog' THEN RAISE EXCEPTION 'Invalid grant: %',rights; END IF;
    PERFORM public.resale_settle_lifetime(r.id,'pay_fixture',r.environment,r.account_id,r.customer_id,7990,r.due_on,'paid');
    IF (SELECT count(*) FROM commercial_private.grants WHERE store_id=r.store_id) <> 1 THEN RAISE EXCEPTION 'Duplicate grant'; END IF;
    IF EXISTS(SELECT 1 FROM public.subscriptions WHERE store_id=r.store_id AND (provider_id IS NOT NULL OR renewal_due_on IS NOT NULL)) THEN RAISE EXCEPTION 'Renewal created'; END IF;
    result:=public.resale_settle_lifetime(r.id,'pay_fixture',r.environment,r.account_id,r.customer_id,7990,r.due_on,'reversed');
    IF result <> 'reversed' OR commercial_private.rights(r.store_id)->>'allowed' <> 'false' THEN RAISE EXCEPTION 'Revocation failed'; END IF;
    result:=public.resale_settle_lifetime(r.id,'pay_fixture',r.environment,r.account_id,r.customer_id,7990,r.due_on,'paid');
    IF result <> 'reversed' THEN RAISE EXCEPTION 'Stale payment reactivated access'; END IF;
  END $$;
  INSERT INTO auth.users(id,email,email_confirmed_at)
   VALUES('10000000-0000-4000-8000-000000000006','resale-storefront@example.invalid',now());
  SELECT public.commercial_set_store_identity('10000000-0000-4000-8000-000000000006','Loja Fixture','resale-storefront');
  INSERT INTO public.resale_lifetime_orders(store_id,owner_id,mode,amount_cents,environment,account_id,customer_id,payment_claimed)
   SELECT id,owner_id,'storefront',9700,'sandbox','10000000-0000-4000-8000-000000000003','cus_storefront',true
   FROM public.stores WHERE slug='resale-storefront';
  DO $$
  DECLARE r public.resale_lifetime_orders%ROWTYPE;
  BEGIN
   SELECT * INTO STRICT r FROM public.resale_lifetime_orders WHERE mode='storefront';
   IF public.resale_settle_lifetime(r.id,'pay_storefront',r.environment,r.account_id,r.customer_id,9700,r.due_on,'paid') <> 'paid'
      OR commercial_private.rights(r.store_id)->>'mode' <> 'storefront'
   THEN RAISE EXCEPTION 'Storefront activation failed'; END IF;
  END $$;
  DO $$
  BEGIN
   IF has_table_privilege('authenticated','public.resale_lifetime_orders','SELECT')
      OR has_function_privilege('authenticated','public.resale_settle_lifetime(uuid,text,text,uuid,text,integer,date,text)','EXECUTE')
   THEN RAISE EXCEPTION 'Merchant can access billing authority'; END IF;
  END $$;
 `);
} catch(error){throw new Error(stage+": "+error.message,{cause:error});}
finally {await db.close();}
});
