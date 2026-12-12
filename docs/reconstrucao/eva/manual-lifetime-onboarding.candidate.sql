-- REVIEW CANDIDATE: register as a CLI-generated migration after isolated PG17 tests.
-- Selection is not an entitlement. Only a live verified Control session can grant.
BEGIN;
CREATE TABLE commercial_private.lifetime_requests(
 store_id uuid PRIMARY KEY REFERENCES public.stores(id),
 mode text NOT NULL CHECK(mode IN ('catalog','storefront')),
 requested_by uuid NOT NULL REFERENCES auth.users(id),
 requested_at timestamptz NOT NULL DEFAULT now(),
 grant_id uuid UNIQUE REFERENCES commercial_private.grants(id)
);
ALTER TABLE commercial_private.lifetime_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON commercial_private.lifetime_requests FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION commercial_private.lifetime_status(p_store uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE r commercial_private.lifetime_requests%ROWTYPE; s jsonb;
BEGIN
 SELECT * INTO r FROM commercial_private.lifetime_requests WHERE store_id=p_store;
 s:=commercial_private.rights(p_store);
 IF r.store_id IS NOT NULL THEN
  RETURN jsonb_build_object('required',false,'mode',r.mode,'status',
   CASE WHEN r.grant_id IS NULL THEN 'pending' WHEN s->>'source'='lifetime' AND s->>'allowed'='true' THEN 'active' ELSE 'revoked' END);
 END IF;
 IF s->>'allowed'='true' OR EXISTS(SELECT 1 FROM public.subscriptions WHERE store_id=p_store) THEN
  RETURN jsonb_build_object('required',false,'mode',s->>'mode','status','legacy');
 END IF;
 RETURN jsonb_build_object('required',true,'mode',null,'status','none');
END $$;
REVOKE ALL ON FUNCTION commercial_private.lifetime_status(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.merchant_lifetime_status(p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE shop uuid;
BEGIN
 SELECT id INTO shop FROM public.stores WHERE owner_id=p_actor;
 IF shop IS NULL OR NOT commercial_private.owner_verified(shop,p_actor) THEN RAISE insufficient_privilege;END IF;
 RETURN commercial_private.lifetime_status(shop);
END $$;
CREATE FUNCTION public.merchant_lifetime_request(p_actor uuid,p_mode text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE shop uuid; slug_value text; state jsonb;
BEGIN
 IF p_mode IS NULL OR p_mode NOT IN ('catalog','storefront') THEN RAISE invalid_parameter_value;END IF;
 SELECT id INTO shop FROM public.stores WHERE owner_id=p_actor;
 IF shop IS NULL OR NOT commercial_private.owner_verified(shop,p_actor) THEN RAISE insufficient_privilege;END IF;
 PERFORM personalized_private.lock_shop(shop);
 SELECT slug INTO slug_value FROM public.stores WHERE id=shop AND owner_id=p_actor AND suspended_at IS NULL FOR UPDATE;
 IF NOT FOUND OR slug_value='loja-'||left(replace(p_actor::text,'-',''),18) THEN RAISE insufficient_privilege;END IF;
 state:=commercial_private.lifetime_status(shop);
 IF state->>'status'='pending' AND state->>'mode'=p_mode THEN RETURN state;END IF;
 IF state->>'required'<>'true' THEN RAISE EXCEPTION 'LIFETIME_SELECTION_ALREADY_SET';END IF;
 INSERT INTO commercial_private.lifetime_requests(store_id,mode,requested_by) VALUES(shop,p_mode,p_actor);
 UPDATE public.stores SET sales_mode=p_mode WHERE id=shop;
 RETURN commercial_private.lifetime_status(shop);
END $$;
CREATE FUNCTION public.control_lifetime_status_verified(p_actor uuid,p_store uuid,p_session uuid,p_exp bigint)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF control_private.verified_admin_session(p_actor,p_session,p_exp) IS NOT TRUE THEN RAISE insufficient_privilege;END IF;
 RETURN commercial_private.lifetime_status(p_store);
END $$;

-- Reuse immutable base offer terms as technical quota snapshot, not as a sale.
-- The legacy schema requires a positive amount for the snapshot/subscription.
-- No provider ID, renewal date, payment operation, charge or schedule is created.
CREATE FUNCTION public.control_lifetime_approve_verified(p_actor uuid,p_store uuid,p_reason text,p_session uuid,p_exp bigint)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r commercial_private.lifetime_requests%ROWTYPE; o commercial_private.offers%ROWTYPE;
 env text; account text; q_id uuid; sub_id uuid; result uuid; owner_value uuid;
 today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date; fingerprint text;
BEGIN
 IF control_private.verified_admin_session(p_actor,p_session,p_exp) IS NOT TRUE OR coalesce(length(trim(p_reason)),0) NOT BETWEEN 8 AND 240 THEN RAISE insufficient_privilege;END IF;
 PERFORM personalized_private.lock_shop(p_store);
 SELECT * INTO r FROM commercial_private.lifetime_requests WHERE store_id=p_store FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'LIFETIME_REQUEST_REQUIRED';END IF;
 IF r.grant_id IS NOT NULL THEN
  IF commercial_private.rights(p_store)->>'source'='lifetime' AND commercial_private.rights(p_store)->>'allowed'='true' THEN RETURN r.grant_id;END IF;
  RAISE EXCEPTION 'LIFETIME_REVIEW_REQUIRED';
 END IF;
 SELECT owner_id INTO owner_value FROM public.stores WHERE id=p_store AND suspended_at IS NULL FOR UPDATE;
 IF owner_value IS DISTINCT FROM r.requested_by OR NOT commercial_private.owner_verified(p_store,owner_value)
 OR EXISTS(SELECT 1 FROM public.subscriptions WHERE store_id=p_store)
 OR EXISTS(SELECT 1 FROM commercial_private.grants WHERE store_id=p_store)
 OR EXISTS(SELECT 1 FROM commercial_private.operations WHERE store_id=p_store)
 OR EXISTS(SELECT 1 FROM public.billing_charges WHERE store_id=p_store)
 THEN RAISE EXCEPTION 'LIFETIME_EXISTING_CONTRACT_REVIEW';END IF;
 SELECT environment INTO STRICT env FROM public.platform_billing_environment WHERE singleton;
 SELECT b.account_id::text INTO STRICT account FROM billing_private.accounts b WHERE b.environment=env;
 SELECT off.* INTO STRICT o FROM commercial_private.offer_definitions d
 JOIN commercial_private.offer_availability a ON a.service_code=d.code
 JOIN commercial_private.offers off ON off.id=a.current_offer_id
 WHERE d.code=CASE r.mode WHEN 'catalog' THEN 'plan.catalog.base' ELSE 'plan.storefront.base' END
 AND d.kind='base' AND d.sales_mode=r.mode AND a.feature_enabled AND off.cycle='MONTHLY';
 fingerprint:=encode(extensions.digest(convert_to('manual-lifetime|'||p_store::text||'|'||o.id::text||'|'||r.requested_at::text,'UTF8'),'sha256'),'hex');
 INSERT INTO commercial_private.quotes(store_id,actor_id,offer_id,service_code,price_version,environment,account_id,currency,cycle,quantity,unit_cents,total_cents,limits,issued_on,expires_on,bundle_monthly_cents,bundle_hash,bundle_mode,quoted_revision,previous_monthly_cents,previous_items,change_kind,activation_preference)
 VALUES(p_store,owner_value,o.id,o.service_code,o.price_version,env,account,'BRL','MONTHLY',1,o.unit_cents,o.unit_cents,o.limits,today,today,o.unit_cents,fingerprint,r.mode,0,0,'[]'::jsonb,'initial','immediate') RETURNING id INTO q_id;
 INSERT INTO commercial_private.quote_items(quote_id,offer_id,offer_code,price_version,quantity,monthly_unit_cents,monthly_line_cents,kind)
 VALUES(q_id,o.id,o.service_code,o.price_version,1,o.unit_cents,o.unit_cents,'base');
 INSERT INTO public.subscriptions(store_id,kind,monthly_cents,provider_environment,status)
 VALUES(p_store,'plan',o.unit_cents,env,'pending') RETURNING id INTO sub_id;
 INSERT INTO commercial_private.grants(subscription_id,store_id,quote_id,kind,valid_from,valid_until_exclusive,granted_by,audit_reference)
 VALUES(sub_id,p_store,q_id,'lifetime',today,NULL,p_actor,trim(p_reason)) RETURNING id INTO result;
 UPDATE commercial_private.lifetime_requests SET grant_id=result WHERE store_id=p_store;
 INSERT INTO commercial_private.audit(store_id,event_type,details)
 VALUES(p_store,'grant_created',jsonb_build_object('grantId',result,'kind','lifetime','actor',p_actor,'reason',trim(p_reason),'manual',true,'noRecurringCharge',true));
 IF commercial_private.rights(p_store)->>'source' IS DISTINCT FROM 'lifetime'
 OR commercial_private.rights(p_store)->>'mode' IS DISTINCT FROM r.mode
 OR commercial_private.rights(p_store)->>'allowed' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'LIFETIME_GRANT_NOT_EFFECTIVE';END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.merchant_lifetime_status(uuid),public.merchant_lifetime_request(uuid,text),public.control_lifetime_status_verified(uuid,uuid,uuid,bigint),public.control_lifetime_approve_verified(uuid,uuid,text,uuid,bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.merchant_lifetime_status(uuid),public.merchant_lifetime_request(uuid,text),public.control_lifetime_status_verified(uuid,uuid,uuid,bigint),public.control_lifetime_approve_verified(uuid,uuid,text,uuid,bigint) TO service_role;
COMMIT;
