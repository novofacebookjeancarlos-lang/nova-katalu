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
