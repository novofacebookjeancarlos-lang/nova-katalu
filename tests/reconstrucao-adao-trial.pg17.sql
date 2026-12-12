-- Genuine business trial (no synthetic monetary evidence).
INSERT INTO auth.users(id,email,email_confirmed_at)
VALUES('10000000-0000-4000-8000-000000000010','rebuild-trial@example.invalid',now());
DO $trial$
DECLARE actor uuid:='10000000-0000-4000-8000-000000000010';
 admin uuid:='10000000-0000-4000-8000-000000000003';
 op uuid:='b0000000-0000-4000-8000-000000000091';
 shop uuid; base uuid; addon uuid; env text; account text:='90000000-0000-4000-8000-000000000004';
 q jsonb; t jsonb; next_q jsonb; rights jsonb; trial_id uuid;
 base_units integer; trial_days integer;
 today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 IF (SELECT id FROM eva_isolated.marker) IS DISTINCT FROM 'synthetic-only'
 THEN RAISE EXCEPTION 'ISOLATED_DATABASE_REQUIRED'; END IF;
 SELECT environment INTO env FROM public.platform_billing_environment WHERE singleton;
 SELECT current_offer_id INTO STRICT base FROM commercial_private.offer_availability WHERE service_code='plan.catalog.base';
 SELECT product_units INTO STRICT base_units FROM commercial_private.offer_definitions WHERE code='plan.catalog.base';
 trial_days:=CASE WHEN base_units=500 THEN 7 ELSE 30 END;
 SELECT id INTO addon FROM commercial_private.offers WHERE service_code='addon.custom_domain';
 shop:=public.commercial_ensure_minimal_store(actor,'trial-reconstruction');
 q:=public.commercial_quote_bundle(shop,actor,env,account,
  jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1)));
 IF env='production' THEN
  UPDATE billing_private.accounts SET production_sales_approved=true
  WHERE environment=env AND account_id=account::uuid AND NOT production_sales_approved;
  IF NOT FOUND THEN RAISE EXCEPTION 'EXPECTED_CLOSED_SYNTHETIC_SALES_GATE'; END IF;
 END IF;
 PERFORM public.commercial_accept_bundle(shop,actor,env,account,
  (q->>'quoteId')::uuid,op,q->>'quoteHash');
 IF env='production' THEN
  UPDATE billing_private.accounts SET production_sales_approved=false WHERE environment=env AND account_id=account::uuid;
 END IF;
 rights:=commercial_private.rights(shop);
 IF (rights->>'allowed')::boolean THEN RAISE EXCEPTION 'UNPAID_TRIAL_BEFORE_CONSENT';END IF;
 BEGIN
  PERFORM public.commercial_start_trial(shop,actor,op,false);
  RAISE EXCEPTION 'TRIAL_WITHOUT_CONSENT_ALLOWED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 t:=public.commercial_start_trial(shop,actor,op,true);
 trial_id:=(t->>'trialId')::uuid;
 IF (t->>'endsExclusive')::date<>today+trial_days OR (t->>'paid')::boolean
 THEN RAISE EXCEPTION 'TRIAL_TERMS_INVALID';END IF;
 IF (public.commercial_start_trial(shop,actor,op,true)->>'reused')::boolean IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'TRIAL_IDEMPOTENCY_FAILED';END IF;
 rights:=commercial_private.rights(shop);
 IF (rights->>'source')<>'trial' OR (rights->>'allowed')::boolean IS DISTINCT FROM true
  OR (rights->'limits'->>'products')::integer<>base_units
  OR (rights->'limits'->>'photos_per_product')::integer<>5
 THEN RAISE EXCEPTION 'TRIAL_GRANT_NOT_AUTHENTIC %',rights;END IF;
 IF addon IS NOT NULL THEN
  next_q:=public.commercial_quote_bundle(shop,actor,env,account,
    jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1),
     jsonb_build_object('offerId',addon,'quantity',1)),'immediate');
  IF (next_q->>'activationPreference')<>'next_renewal'
    OR next_q->>'quoteHash' IS NOT NULL
  THEN RAISE EXCEPTION 'TRIAL_ADDON_IMMEDIATE_WITHOUT_PAYMENT';END IF;
 END IF;
 -- The independent paid-store fixture may contain multiple genuine
 -- financial revisions. Trial integrity is strictly TENANT-scoped, not a
 -- brittle global count of unrelated verified provider events.
 IF EXISTS(SELECT 1 FROM billing_private.observations o
   JOIN public.subscriptions s ON s.id=o.contract_id WHERE s.store_id=shop)
  OR EXISTS(SELECT 1 FROM commercial_private.item_coverage a
    JOIN commercial_private.subscription_items i ON i.id=a.subscription_item_id
    WHERE i.store_id=shop)
 THEN RAISE EXCEPTION 'TRIAL_FORGED_PAYMENT';END IF;
 IF NOT public.commercial_control_revoke_grant(admin,shop,trial_id,
  'end trial in isolated fixture')
 THEN RAISE EXCEPTION 'TRIAL_REVOKE_FAILED';END IF;
 IF (commercial_private.rights(shop)->>'allowed')::boolean
 THEN RAISE EXCEPTION 'TRIAL_REVOCATION_FAILED';END IF;
 BEGIN
  PERFORM public.commercial_start_trial(shop,actor,op,true);
  RAISE EXCEPTION 'TRIAL_REACTIVATED_AFTER_REVOKE';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $trial$;
