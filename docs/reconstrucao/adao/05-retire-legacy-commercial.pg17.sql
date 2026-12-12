-- Cutover gate: no old subscription-per-addon, personalized prices, free pilot,
-- shadow or finance-quote API may remain callable. Historical schema is preserved
-- for Eva's later replacement migration; no drop of billed financial evidence.
BEGIN;
SET LOCAL lock_timeout='5s';

-- The new commercial SQL implementation already supersedes these entry points.
-- No broad REVOKE on Roberto's fenced Asaas payment, financial observation
-- writer, or on Felipe's canonical save_catalog_product/save_catalog_product_cost.
DO $retire$
DECLARE r record; function_names text[]:=ARRAY[
 'reserve_upgrade_contract','ensure_plan_contract',
 'commercial_create_quote','commercial_accept_quote','commercial_read_quote',
 'commercial_read_offer','commercial_read_contracts','commercial_read_grants',
 'commercial_read_usage','commercial_read_coverage','commercial_read_observations',
 'commercial_read_operation','commercial_transition_operation',
 'commercial_verify_legacy_contract','commercial_bind_verified_contract',
 'commercial_quote_target','billing_quote_target','billing_quote_evidence',
 'reserve_personalized_initial','start_personalized_trial',
 'prepare_personalized_trial_conversion','upgrade_personalized_trial',
 'reserve_paid_plan_upgrade','confirm_paid_plan_upgrade',
 'confirm_trial_billing','control_set_store_courtesy',
 'control_upgrade_pilot','control_set_personalized_trial_campaign'
 ];
BEGIN
 FOR r IN
  SELECT p.oid::regprocedure AS signature,n.nspname
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname=ANY(function_names)
 LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',
   r.signature);
 END LOOP;
END $retire$;
-- The remaining paid access readers now use commercial_private.rights,
-- so a missing module flag cannot enable any separate entitlement.
-- Explicit deny for the old upgrade reservation, even under the function owner.
CREATE OR REPLACE FUNCTION public.reserve_upgrade_contract(shop uuid,requested_kind text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN RAISE EXCEPTION 'COMMERCIAL_LEGACY_ADDON_SUBSCRIPTION_RETIRED'
 USING errcode='42501'; END $$;
REVOKE ALL ON FUNCTION public.reserve_upgrade_contract(uuid,text)
 FROM PUBLIC,anon,authenticated,service_role;
-- Quote target remains in M09 for historical source/object dependency only;
-- it is no longer executable by the server role, and no new API references it.
COMMIT;
