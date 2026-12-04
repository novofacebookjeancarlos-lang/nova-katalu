-- Adão 15: review-only SQL proposal. Apply AFTER canonical migrations and Adão 07/11
-- with Roberto's verified observation integration, ONLY in disposable PostgreSQL 17.
-- Never migrate the historical 20261203164000 file, create revenue, or enable production.
BEGIN;
SET LOCAL lock_timeout='5s';

-- A first due date, a provider subscription ID or an unverified paid_until
-- cannot make a store paid. Only settled charges for the SAME plan/store matter.
CREATE FUNCTION personalized_private.paid_plan_current(shop uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(
  SELECT 1 FROM public.subscriptions b
  JOIN public.stores s ON s.id=b.store_id AND s.suspended_at IS NULL
  JOIN public.platform_billing_environment cfg ON cfg.singleton AND cfg.environment=b.provider_environment
  JOIN public.billing_charges c ON c.entitlement_id=b.id AND c.store_id=b.store_id
  WHERE b.store_id=shop AND b.kind='plan' AND b.status IN ('active','late')
    AND b.canceled_at IS NULL AND b.provider_id IS NOT NULL
    AND b.paid_until >= (now() AT TIME ZONE 'America/Sao_Paulo')::date
    AND c.status='paid' AND c.amount_cents>0
    AND c.due_on <= (now() AT TIME ZONE 'America/Sao_Paulo')::date
    AND (c.due_on+INTERVAL '1 month')::date-1 >= (now() AT TIME ZONE 'America/Sao_Paulo')::date)
$$;
REVOKE ALL ON FUNCTION personalized_private.paid_plan_current(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Explicit audit-backed lifetime rights are distinct from financial coverage.
CREATE FUNCTION personalized_private.lifetime_active(shop uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(
  SELECT 1 FROM public.legacy_lifetime_grants g
  JOIN public.stores s ON s.id=g.store_id AND s.suspended_at IS NULL AND s.sales_mode=g.sales_mode
  JOIN auth.users u ON u.id=s.owner_id
  WHERE g.store_id=shop AND g.revoked_at IS NULL AND g.granted_at<=now()
    AND length(trim(g.evidence_reference))>0
    AND NOT EXISTS(SELECT 1 FROM control_private.account_blocks x WHERE x.user_id=s.owner_id)
    AND NOT coalesce((to_jsonb(u)->>'banned_until')::timestamptz>now(),false))
$$;
REVOKE ALL ON FUNCTION personalized_private.lifetime_active(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Do not allow direct trial RPCs to bypass the same billing-ready gate used
-- by the public and merchant authorizers.
CREATE OR REPLACE FUNCTION public.personalized_trial_access(shop uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(
  SELECT 1 FROM public.personalized_trials tr
  JOIN public.stores s ON s.id=tr.store_id AND s.suspended_at IS NULL AND s.owner_id=tr.actor_id
  JOIN auth.users u ON u.id=s.owner_id
  JOIN public.subscriptions b ON b.id=tr.contract_id AND b.store_id=tr.store_id AND b.kind='plan'
  JOIN public.platform_billing_environment cfg ON cfg.singleton AND cfg.environment=b.provider_environment
  WHERE tr.store_id=shop AND tr.revoked_at IS NULL AND tr.billing_ready_at IS NOT NULL
    AND b.provider_id IS NOT NULL AND b.customer_ref IS NOT NULL
    AND b.canceled_at IS NULL AND b.status IN ('pending','active')
    AND tr.started_at<=now() AND tr.ends_at>now()
    AND NOT EXISTS(SELECT 1 FROM control_private.account_blocks x WHERE x.user_id=s.owner_id)
    AND NOT coalesce((to_jsonb(u)->>'banned_until')::timestamptz>now(),false))
$$;
REVOKE ALL ON FUNCTION public.personalized_trial_access(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.personalized_trial_access(uuid) TO service_role;

-- Only a previously paid billing cycle may start a 3/7-day renewal grace.
-- first_due_on is NEVER substituted when there is no payment.
CREATE OR REPLACE FUNCTION personalized_private.billing_state(shop uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE st record; today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
 first_grace date;
BEGIN
 SELECT s.id,s.owner_id,s.suspended_at,
        b.id AS contract_id,b.status,b.provider_id,b.provider_environment,b.paid_until,
        b.canceled_at,b.cancel_at_period_end,
        pcs.contract_id AS personalized_contract,pcs.support_locked_at,
        tr.store_id AS trial_store,tr.billing_ready_at
 INTO st
 FROM public.stores s
 LEFT JOIN public.subscriptions b ON b.store_id=s.id AND b.kind='plan'
 LEFT JOIN public.personalized_contract_state pcs ON pcs.store_id=s.id AND pcs.contract_id=b.id
 LEFT JOIN public.personalized_trials tr ON tr.store_id=s.id AND tr.contract_id=b.id
 WHERE s.id=shop;
 IF NOT FOUND THEN RETURN 'unavailable'; END IF;
 IF st.support_locked_at IS NOT NULL THEN RETURN 'support_locked'; END IF;
 IF st.suspended_at IS NOT NULL
    OR EXISTS(SELECT 1 FROM control_private.account_blocks x WHERE x.user_id=st.owner_id)
    OR EXISTS(SELECT 1 FROM auth.users u WHERE u.id=st.owner_id
      AND coalesce((to_jsonb(u)->>'banned_until')::timestamptz>now(),false))
 THEN RETURN 'unavailable'; END IF;
 IF control_private.courtesy_active(shop) THEN RETURN 'courtesy'; END IF;
 IF personalized_private.lifetime_active(shop) THEN RETURN 'lifetime'; END IF;

 IF st.contract_id IS NULL OR st.canceled_at IS NOT NULL OR st.status='canceled'
    OR NOT EXISTS(SELECT 1 FROM public.platform_billing_environment cfg
      WHERE cfg.singleton AND cfg.environment=st.provider_environment)
 THEN RETURN 'unavailable'; END IF;
 IF st.personalized_contract IS NULL THEN RETURN 'legacy'; END IF;
 IF public.personalized_trial_access(shop) THEN RETURN 'trial'; END IF;
 IF personalized_private.paid_plan_current(shop) THEN RETURN 'current'; END IF;
 IF st.provider_id IS NOT NULL AND st.paid_until IS NOT NULL
    AND st.paid_until < today AND NOT coalesce(st.cancel_at_period_end,false)
    AND st.status IN ('active','late','suspended')
    AND EXISTS(
      SELECT 1 FROM public.billing_charges c
      WHERE c.entitlement_id=st.contract_id AND c.store_id=shop
        AND c.status='paid' AND c.amount_cents>0 AND c.due_on<=today
        AND (c.due_on+INTERVAL '1 month')::date-1=st.paid_until)
 THEN
   first_grace:=st.paid_until+1;
   IF today>=first_grace+7 THEN RETURN 'support_locked'; END IF;
   IF today>=first_grace+3 THEN RETURN 'grace_panel'; END IF;
   RETURN 'grace_public';
 END IF;
 IF st.trial_store IS NOT NULL AND st.billing_ready_at IS NULL THEN RETURN 'preparing'; END IF;
 IF st.provider_id IS NULL THEN RETURN 'preparing'; END IF;
 RETURN 'unavailable';
END $$;
REVOKE ALL ON FUNCTION personalized_private.billing_state(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Public storefront is unavailable in panel-only grace.
CREATE OR REPLACE FUNCTION public.store_access_allowed(shop uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE personalized_private.billing_state(shop)
 WHEN 'courtesy' THEN true WHEN 'lifetime' THEN true
 WHEN 'trial' THEN true WHEN 'current' THEN true WHEN 'grace_public' THEN true
 WHEN 'legacy' THEN personalized_private.paid_plan_current(shop)
 ELSE false END
$$;
REVOKE ALL ON FUNCTION public.store_access_allowed(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.store_access_allowed(uuid) TO service_role;

-- A single shared panel predicate replaces divergent service/merchant decisions.
CREATE FUNCTION personalized_private.panel_entitled(shop uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE personalized_private.billing_state(shop)
 WHEN 'courtesy' THEN true WHEN 'lifetime' THEN true WHEN 'trial' THEN true
 WHEN 'current' THEN true WHEN 'grace_public' THEN true WHEN 'grace_panel' THEN true
 WHEN 'legacy' THEN personalized_private.paid_plan_current(shop)
 ELSE false END
$$;
REVOKE ALL ON FUNCTION personalized_private.panel_entitled(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.merchant_paid_access(shop uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.owns_store(shop) AND personalized_private.panel_entitled(shop)
$$;
REVOKE ALL ON FUNCTION public.merchant_paid_access(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.merchant_paid_access(uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION ai_private.merchant_access(shop uuid,actor uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.stores s JOIN auth.users u ON u.id=s.owner_id
 WHERE s.id=shop AND s.owner_id=actor AND u.email_confirmed_at IS NOT NULL
  AND s.suspended_at IS NULL AND s.onboarding_step>=6
  AND personalized_private.panel_entitled(shop))
$$;
REVOKE ALL ON FUNCTION ai_private.merchant_access(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION ai_private.merchant_access(uuid,uuid) TO service_role;

-- Paid contracts must read ACTIVE terms, not unpublished/pending proposals.
-- Each grant reads its own terms or audited lifetime limits.
CREATE OR REPLACE FUNCTION personalized_private.current_limits(shop uuid)
RETURNS TABLE(product_limit integer,photo_limit integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE state text:=personalized_private.billing_state(shop);
BEGIN
 IF state='courtesy' THEN
  RETURN QUERY SELECT t.max_products,t.max_photos_per_product
  FROM control_private.store_courtesies g
  JOIN public.personalized_contract_terms t ON t.id=g.terms_id
    AND t.store_id=g.store_id AND t.kind='plan'
  WHERE g.store_id=shop AND control_private.courtesy_active(shop);
 ELSIF state='lifetime' THEN
  RETURN QUERY SELECT g.max_products,g.max_photos_per_product
  FROM public.legacy_lifetime_grants g
  WHERE g.store_id=shop AND g.revoked_at IS NULL AND personalized_private.lifetime_active(shop);
 ELSIF state='trial' THEN
  RETURN QUERY SELECT t.max_products,t.max_photos_per_product
  FROM public.personalized_trials tr
  JOIN public.personalized_contract_terms t ON t.id=tr.terms_id
    AND t.contract_id=tr.contract_id AND t.store_id=tr.store_id AND t.kind='plan'
  WHERE tr.store_id=shop AND public.personalized_trial_access(shop);
 ELSIF state IN ('current','grace_public','grace_panel') THEN
  RETURN QUERY SELECT t.max_products,t.max_photos_per_product
  FROM public.personalized_contract_state pcs
  JOIN public.personalized_contract_terms t ON t.id=pcs.active_terms_id
   AND t.contract_id=pcs.contract_id AND t.store_id=pcs.store_id AND t.kind='plan'
  WHERE pcs.store_id=shop;
 ELSE
  RAISE EXCEPTION 'COMMERCIAL_ENTITLEMENT_DENIED' USING errcode='42501';
 END IF;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501';
 END IF;
END $$;
REVOKE ALL ON FUNCTION personalized_private.current_limits(uuid)
 FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.merchant_plan_limits(shop uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE cap integer; photos integer; used bigint; state text;
BEGIN
 IF NOT public.merchant_paid_access(shop) THEN
  RAISE EXCEPTION 'Acesso ao painel indisponível' USING errcode='42501';
 END IF;
 state:=personalized_private.billing_state(shop);
 IF state<>'legacy' OR EXISTS(
  SELECT 1 FROM personalized_private.enforced_stores e WHERE e.store_id=shop)
 THEN
  SELECT product_limit,photo_limit INTO cap,photos FROM personalized_private.current_limits(shop);
  IF NOT FOUND OR cap IS NULL OR photos IS NULL THEN
   RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
 ELSE
  photos:=100;
 END IF;
 IF EXISTS(SELECT 1 FROM personalized_private.enforced_stores e WHERE e.store_id=shop) THEN
  SELECT product_count INTO used FROM public.personalized_usage_counters WHERE store_id=shop;
  IF used IS NULL THEN RAISE EXCEPTION 'Contador do plano indisponível'; END IF;
 ELSE
  SELECT count(*) INTO used FROM public.products WHERE store_id=shop;
 END IF;
 RETURN jsonb_build_object('maxProducts',cap,'maxPhotos',photos,'productCount',used);
END $$;
REVOKE ALL ON FUNCTION public.merchant_plan_limits(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.merchant_plan_limits(uuid) TO authenticated;

-- Persistent 7-day lock applies only to expired, actually paid cycles.
CREATE OR REPLACE FUNCTION personalized_private.mark_support_lock(shop uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE paid_end date;
BEGIN
 PERFORM personalized_private.lock_shop(shop);
 IF personalized_private.billing_state(shop)<>'support_locked' THEN RETURN false; END IF;
 SELECT b.paid_until INTO paid_end
 FROM public.personalized_contract_state pcs
 JOIN public.subscriptions b ON b.id=pcs.contract_id AND b.store_id=pcs.store_id AND b.kind='plan'
 WHERE pcs.store_id=shop AND b.paid_until IS NOT NULL AND EXISTS(
  SELECT 1 FROM public.billing_charges c
  WHERE c.entitlement_id=b.id AND c.store_id=shop AND c.status='paid' AND c.amount_cents>0
   AND (c.due_on+INTERVAL '1 month')::date-1=b.paid_until);
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE public.personalized_contract_state pcs
 SET support_locked_at=now(),support_lock_due_on=paid_end+1
 WHERE pcs.store_id=shop AND pcs.support_locked_at IS NULL;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION personalized_private.mark_support_lock(uuid)
 FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.expire_personalized_plans(batch_size integer DEFAULT 200)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE shop uuid; total integer:=0;
BEGIN
 IF batch_size IS NULL OR batch_size NOT BETWEEN 1 AND 1000 THEN
  RAISE EXCEPTION 'Lote inválido'; END IF;
 FOR shop IN
  SELECT pcs.store_id FROM public.personalized_contract_state pcs
  JOIN public.subscriptions b ON b.id=pcs.contract_id AND b.store_id=pcs.store_id AND b.kind='plan'
  WHERE pcs.support_locked_at IS NULL AND b.paid_until IS NOT NULL
    AND b.paid_until+8 <= (now() AT TIME ZONE 'America/Sao_Paulo')::date
    AND personalized_private.billing_state(pcs.store_id)='support_locked'
  ORDER BY pcs.store_id LIMIT batch_size
 LOOP
  IF personalized_private.mark_support_lock(shop) THEN total:=total+1; END IF;
 END LOOP;
 RETURN total;
END $$;
REVOKE ALL ON FUNCTION public.expire_personalized_plans(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.expire_personalized_plans(integer) TO service_role;

-- Preserve Felipe's canonical path save_catalog_product_cost -> save_catalog_product.
-- Only Adão's PRIVATE reservation is re-authorized; no product RPC is introduced.
CREATE OR REPLACE FUNCTION commercial_private.reserve_product_creation(
 p_store uuid,p_actor uuid,p_environment text,p_account text,p_operation uuid,p_quantity integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE max_products integer; used_products integer; outstanding bigint;
 previous commercial_private.usage_reservations%ROWTYPE;
 plan public.subscriptions%ROWTYPE; access_state text; grant_key text;
 receipt_contract uuid; reservation_id uuid;
BEGIN
 IF p_quantity IS DISTINCT FROM 1 OR p_operation IS NULL
  OR p_environment NOT IN ('sandbox','production')
  OR NOT EXISTS(SELECT 1 FROM public.stores s
   WHERE s.id=p_store AND s.owner_id=p_actor AND s.suspended_at IS NULL)
 THEN RAISE EXCEPTION 'COMMERCIAL_USAGE_DENIED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM billing_private.accounts a
  JOIN public.platform_billing_environment cfg ON cfg.singleton AND cfg.environment=a.environment
  WHERE a.environment=p_environment AND a.account_id::text=p_account)
 THEN RAISE EXCEPTION 'COMMERCIAL_ACCOUNT_UNVERIFIED'; END IF;
 PERFORM 1 FROM public.stores WHERE id=p_store FOR UPDATE;
 SELECT * INTO previous FROM commercial_private.usage_reservations r
 WHERE r.store_id=p_store AND r.environment=p_environment AND r.account_id=p_account
  AND r.operation_id=p_operation AND r.resource='products' FOR UPDATE;
 IF FOUND THEN
  IF previous.quantity<>1 OR previous.state='released' THEN
   RAISE EXCEPTION 'COMMERCIAL_USAGE_CONFLICT'; END IF;
  -- A retry cannot bypass a revocation, cancellation, or payment reversal.
  IF personalized_private.billing_state(p_store) NOT IN
    ('current','grace_public','trial','courtesy','lifetime')
    OR NOT public.store_access_allowed(p_store)
  THEN RAISE EXCEPTION 'COMMERCIAL_ENTITLEMENT_DENIED'; END IF;
  RETURN jsonb_build_object('reservationId',previous.id,'reused',true,'usedAfter',NULL);
 END IF;
 access_state:=personalized_private.billing_state(p_store);
 IF access_state NOT IN ('current','grace_public','trial','courtesy','lifetime')
   OR NOT public.store_access_allowed(p_store)
 THEN RAISE EXCEPTION 'COMMERCIAL_ENTITLEMENT_DENIED'; END IF;
 SELECT * INTO plan FROM public.subscriptions b
 WHERE b.store_id=p_store AND b.kind='plan' AND b.provider_environment=p_environment FOR UPDATE;
 IF access_state IN ('current','grace_public') THEN
  IF NOT FOUND OR plan.provider_id IS NULL THEN
   RAISE EXCEPTION 'COMMERCIAL_ENTITLEMENT_DENIED'; END IF;
  receipt_contract:=plan.id;
 ELSIF access_state='trial' THEN
  IF NOT FOUND OR NOT public.personalized_trial_access(p_store) THEN
   RAISE EXCEPTION 'COMMERCIAL_ENTITLEMENT_DENIED'; END IF;
  SELECT 'trial:'||tr.contract_id::text INTO grant_key FROM public.personalized_trials tr
  WHERE tr.store_id=p_store AND tr.contract_id=plan.id FOR SHARE;
 ELSIF access_state='courtesy' THEN
  SELECT 'courtesy:'||g.store_id::text INTO grant_key FROM control_private.store_courtesies g
  WHERE g.store_id=p_store AND g.revoked_at IS NULL FOR SHARE;
 ELSIF access_state='lifetime' THEN
  SELECT 'lifetime:'||g.store_id::text INTO grant_key FROM public.legacy_lifetime_grants g
  WHERE g.store_id=p_store AND g.revoked_at IS NULL FOR SHARE;
 END IF;
 IF receipt_contract IS NULL AND grant_key IS NULL THEN
  RAISE EXCEPTION 'COMMERCIAL_ENTITLEMENT_DENIED'; END IF;
 SELECT product_limit INTO max_products FROM personalized_private.current_limits(p_store);
 IF max_products IS NULL OR max_products<1 THEN
  RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE'; END IF;
 SELECT c.product_count INTO used_products FROM public.personalized_usage_counters c
 WHERE c.store_id=p_store AND c.initialized_at IS NOT NULL FOR UPDATE;
 IF used_products IS NULL THEN RAISE EXCEPTION 'COMMERCIAL_METER_UNAVAILABLE'; END IF;
 SELECT coalesce(sum(r.quantity),0) INTO outstanding
 FROM commercial_private.usage_reservations r
 WHERE r.store_id=p_store AND r.environment=p_environment AND r.account_id=p_account
  AND r.resource='products' AND r.state='reserved';
 IF used_products::bigint+outstanding+1>max_products THEN
  RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED'; END IF;
 INSERT INTO commercial_private.usage_reservations(
  operation_id,store_id,environment,account_id,contract_id,grant_id,resource,quantity)
 VALUES(p_operation,p_store,p_environment,p_account,receipt_contract,grant_key,'products',1)
 RETURNING id INTO reservation_id;
 INSERT INTO commercial_private.audit(store_id,operation_id,event_type)
 VALUES(p_store,p_operation,'usage_reserved');
 RETURN jsonb_build_object('reservationId',reservation_id,'reused',false,
  'usedAfter',used_products::bigint+outstanding+1);
END $$;
REVOKE ALL ON FUNCTION commercial_private.reserve_product_creation(uuid,uuid,text,text,uuid,integer)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION commercial_private.reserve_product_creation(uuid,uuid,text,text,uuid,integer)
 TO service_role;
-- Service-role public reserve and commit remain revoked; SECURITY DEFINER Felipe
-- is still the sole writer that coordinates reservation + INSERT + stock + commit.
COMMIT;
