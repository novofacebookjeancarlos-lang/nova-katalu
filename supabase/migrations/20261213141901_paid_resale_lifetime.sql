BEGIN;
ALTER TABLE public.stores ADD CONSTRAINT stores_resale_host_reserved CHECK(slug <> 'revenda');
CREATE TABLE public.resale_lifetime_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid UNIQUE NOT NULL REFERENCES public.stores(id),
 owner_id uuid NOT NULL REFERENCES auth.users(id),
 mode text NOT NULL CHECK(mode IN ('catalog','storefront')),
 amount_cents integer NOT NULL CHECK((mode='catalog' AND amount_cents=7990) OR (mode='storefront' AND amount_cents=9700)),
 environment text NOT NULL CHECK(environment IN ('sandbox','production')),
 account_id uuid NOT NULL,
 due_on date NOT NULL DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date,
 customer_id text,
 customer_claimed boolean NOT NULL DEFAULT false,
 payment_claimed boolean NOT NULL DEFAULT false,
 payment_id text,
 grant_id uuid UNIQUE REFERENCES commercial_private.grants(id),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','paid','reversed')),
 UNIQUE(environment,payment_id)
);
ALTER TABLE public.resale_lifetime_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.resale_lifetime_orders FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON public.resale_lifetime_orders TO service_role;

CREATE FUNCTION public.resale_settle_lifetime(p_order uuid,p_payment text,p_environment text,p_account uuid,p_customer text,p_amount integer,p_due date,p_outcome text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.resale_lifetime_orders%ROWTYPE; o commercial_private.offers%ROWTYPE;
 shop uuid; owner_value uuid; env text; account text; q_id uuid; sub_id uuid; result uuid;
 today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date; fingerprint text;
BEGIN
 SELECT store_id INTO STRICT shop FROM public.resale_lifetime_orders WHERE id=p_order;
 PERFORM personalized_private.lock_shop(shop);
 SELECT * INTO STRICT r FROM public.resale_lifetime_orders WHERE id=p_order FOR UPDATE;
 IF NOT r.payment_claimed OR p_payment IS NULL OR p_payment !~ '^pay_[a-zA-Z0-9_]+$'
 OR (r.payment_id IS NOT NULL AND r.payment_id<>p_payment)
 OR r.environment IS DISTINCT FROM p_environment OR r.account_id IS DISTINCT FROM p_account
 OR r.customer_id IS NULL OR r.customer_id IS DISTINCT FROM p_customer
 OR r.amount_cents IS DISTINCT FROM p_amount OR r.due_on IS DISTINCT FROM p_due
 OR p_outcome IS NULL OR p_outcome NOT IN ('pending','paid','reversed')
 OR NOT public.commercial_verify_account(p_environment,p_account::text)
 THEN RAISE EXCEPTION 'RESALE_PAYMENT_MISMATCH'; END IF;
 UPDATE public.resale_lifetime_orders SET payment_id=p_payment WHERE id=r.id;
 IF r.state='reversed' THEN RETURN 'reversed'; END IF;
 IF p_outcome='reversed' THEN
  UPDATE commercial_private.grants SET revoked_at=now() WHERE id=r.grant_id AND revoked_at IS NULL;
  UPDATE public.resale_lifetime_orders SET state='reversed' WHERE id=r.id;
  INSERT INTO commercial_private.audit(store_id,event_type,details)
   VALUES(shop,'grant_revoked',jsonb_build_object('grantId',r.grant_id,'paymentId',p_payment,'resale',true));
  RETURN 'reversed';
 END IF;
 IF r.state='paid' OR p_outcome='pending' THEN RETURN r.state; END IF;

 SELECT owner_id INTO owner_value FROM public.stores WHERE id=shop AND suspended_at IS NULL FOR UPDATE;
 IF owner_value IS DISTINCT FROM r.owner_id OR NOT commercial_private.owner_verified(shop,r.owner_id)
 OR EXISTS(SELECT 1 FROM public.subscriptions WHERE store_id=shop)
 OR EXISTS(SELECT 1 FROM commercial_private.operations WHERE store_id=shop)
 OR EXISTS(SELECT 1 FROM public.billing_charges WHERE store_id=shop)
 THEN RAISE EXCEPTION 'RESALE_STORE_NOT_ELIGIBLE'; END IF;
 env:=r.environment;
 account:=r.account_id::text;
 SELECT off.* INTO STRICT o FROM commercial_private.offer_definitions d
 JOIN commercial_private.offer_availability a ON a.service_code=d.code
 JOIN commercial_private.offers off ON off.id=a.current_offer_id
 WHERE d.code=CASE r.mode WHEN 'catalog' THEN 'plan.catalog.base' ELSE 'plan.storefront.base' END
 AND d.kind='base' AND d.sales_mode=r.mode AND off.cycle='MONTHLY';
 UPDATE public.stores SET sales_mode=r.mode WHERE id=shop;
 fingerprint:=encode(extensions.digest(convert_to('paid-lifetime|'||shop::text||'|'||o.id::text||'|'||r.id::text,'UTF8'),'sha256'),'hex');
 INSERT INTO commercial_private.quotes(store_id,actor_id,offer_id,service_code,price_version,environment,account_id,currency,cycle,quantity,unit_cents,total_cents,limits,issued_on,expires_on,bundle_monthly_cents,bundle_hash,bundle_mode,quoted_revision,previous_monthly_cents,previous_items,change_kind,activation_preference)
 VALUES(shop,owner_value,o.id,o.service_code,o.price_version,env,account,'BRL','MONTHLY',1,o.unit_cents,o.unit_cents,o.limits,today,today,o.unit_cents,fingerprint,r.mode,0,0,'[]'::jsonb,'initial','immediate') RETURNING id INTO q_id;
 INSERT INTO commercial_private.quote_items(quote_id,offer_id,offer_code,price_version,quantity,monthly_unit_cents,monthly_line_cents,kind)
 VALUES(q_id,o.id,o.service_code,o.price_version,1,o.unit_cents,o.unit_cents,'base');
 INSERT INTO public.subscriptions(store_id,kind,monthly_cents,provider_environment,status)
 VALUES(shop,'plan',o.unit_cents,env,'pending') RETURNING id INTO sub_id;
 INSERT INTO commercial_private.grants(subscription_id,store_id,quote_id,kind,valid_from,valid_until_exclusive,granted_by,audit_reference)
 VALUES(sub_id,shop,q_id,'lifetime',today,NULL,r.owner_id,p_payment) RETURNING id INTO result;
 UPDATE public.resale_lifetime_orders SET state='paid',grant_id=result WHERE id=r.id;
 INSERT INTO commercial_private.audit(store_id,event_type,details)
  VALUES(shop,'grant_created',jsonb_build_object('grantId',result,'paymentId',p_payment,'resale',true));
 IF commercial_private.rights(shop)->>'source' IS DISTINCT FROM 'lifetime'
 OR commercial_private.rights(shop)->>'mode' IS DISTINCT FROM r.mode
 OR commercial_private.rights(shop)->>'allowed' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'LIFETIME_GRANT_NOT_EFFECTIVE'; END IF;
 RETURN 'paid';
END $$;
REVOKE ALL ON FUNCTION public.resale_settle_lifetime(uuid,text,text,uuid,text,integer,date,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.resale_settle_lifetime(uuid,text,text,uuid,text,integer,date,text) TO service_role;
CREATE FUNCTION public.resale_settle_fenced_lifetime(p_order uuid,p_payment text,p_environment text,p_account uuid,p_customer text,p_amount integer,p_due date,p_outcome text,p_job bigint,p_lease uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result text;
BEGIN
 PERFORM 1 FROM billing_private.jobs WHERE id=p_job AND environment=p_environment
  AND account_id=p_account AND kind='payment' AND payment_id=p_payment
  AND state='processing' AND lease_id=p_lease AND lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'BILLING_LEASE_LOST'; END IF;
 result:=public.resale_settle_lifetime(p_order,p_payment,p_environment,p_account,p_customer,p_amount,p_due,p_outcome);
 UPDATE billing_private.jobs SET state='done',lease_id=NULL,lease_until=NULL,last_error_code=NULL,finished_at=clock_timestamp()
 WHERE id=p_job AND lease_until>clock_timestamp();
 IF NOT FOUND THEN RAISE EXCEPTION 'BILLING_LEASE_LOST'; END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.resale_settle_fenced_lifetime(uuid,text,text,uuid,text,integer,date,text,bigint,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.resale_settle_fenced_lifetime(uuid,text,text,uuid,text,integer,date,text,bigint,uuid) TO service_role;
COMMIT;
