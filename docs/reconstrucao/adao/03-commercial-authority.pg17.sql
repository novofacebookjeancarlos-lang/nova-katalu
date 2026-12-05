-- One entitlement authority: paid evidence from Roberto or explicit audited grant.
-- This candidate replaces historical personalized/upgrade authorization readers;
-- no client/server fallback, no new recurring provider ID per item.
BEGIN;
SET LOCAL lock_timeout='5s';

-- A paid item must carry its OWN verified job + coverage. An unrelated paid
-- base invoice or another addon cannot authorize this item.
CREATE FUNCTION commercial_private.item_paid_at(p_item uuid,p_at date)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(
  SELECT 1 FROM commercial_private.subscription_items i
  JOIN commercial_private.item_coverage a ON a.subscription_item_id=i.id
  JOIN commercial_private.coverage c ON c.id=a.coverage_id
   AND c.contract_id=i.subscription_id AND c.store_id=i.store_id
  JOIN public.billing_charges ch ON ch.provider_payment_id=c.charge_id
   AND ch.entitlement_id=c.contract_id AND ch.store_id=c.store_id AND ch.status='paid'
  JOIN billing_private.observations o ON o.job_id=a.source_job_id
   AND o.payment_id=c.charge_id AND o.contract_id=c.contract_id AND o.result='applied'
  JOIN billing_private.jobs j ON j.id=o.job_id AND j.environment=c.environment
   AND j.account_id::text=c.account_id
  JOIN public.subscriptions sub ON sub.id=c.contract_id
   AND sub.provider_environment=c.environment AND sub.provider_id IS NOT NULL
  JOIN public.platform_billing_environment cfg ON cfg.singleton AND cfg.environment=c.environment
  JOIN commercial_private.financial_observations fo
   ON fo.coverage_id=c.id AND fo.source_job_id=o.job_id
  WHERE i.id=p_item AND i.starts_on<=p_at
   AND (i.ends_on IS NULL OR p_at<i.ends_on)
   AND c.start_on<=p_at AND p_at<c.end_exclusive
   AND fo.id=(SELECT newest.id FROM commercial_private.financial_observations newest
     WHERE newest.coverage_id=c.id ORDER BY newest.provider_revision DESC LIMIT 1)
   AND fo.disposition='retain' AND fo.state='confirmed'
 )
$$;
REVOKE ALL ON FUNCTION commercial_private.item_paid_at(uuid,date)
 FROM PUBLIC,anon,authenticated,service_role;

-- Single canonical authority for every storefront, panel, integration and
-- Felipe quota transaction. A refund invalidates only its own item provenance.
CREATE FUNCTION commercial_private.rights(shop uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE store_row public.stores%ROWTYPE; sub public.subscriptions%ROWTYPE;
 cfg_env text; today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
 coverage_end date; grant_row commercial_private.grants%ROWTYPE;
 source_value text:='none'; reason_value text:='not_contracted';
 mode_value text; base_count integer:=0; products_count bigint:=0; photos_count bigint:=0;
 active_codes text[]:='{}'; services text[]:='{}'; active_items jsonb:='[]'::jsonb;
 used_products integer; item record; grant_quote uuid; chosen_base uuid;
BEGIN
 SELECT * INTO store_row FROM public.stores WHERE id=shop;
 IF NOT FOUND OR store_row.suspended_at IS NOT NULL OR
  EXISTS(SELECT 1 FROM control_private.account_blocks b WHERE b.user_id=store_row.owner_id)
  OR EXISTS(SELECT 1 FROM auth.users u WHERE u.id=store_row.owner_id
   AND coalesce((to_jsonb(u)->>'banned_until')::timestamptz>now(),false))
 THEN RETURN jsonb_build_object('allowed',false,'publicAllowed',false,'panelAllowed',false,
   'reason','store_suspended','source','none','mode',null,'limits',null,'services','[]'::jsonb);END IF;
 SELECT * INTO sub FROM public.subscriptions WHERE store_id=shop AND kind='plan';
 IF NOT FOUND OR sub.status='canceled' OR sub.canceled_at IS NOT NULL
 THEN RETURN jsonb_build_object('allowed',false,'publicAllowed',false,'panelAllowed',false,
   'reason','not_contracted','source','none','mode',null,'limits',null,'services','[]'::jsonb);END IF;
 SELECT environment INTO cfg_env FROM public.platform_billing_environment WHERE singleton;
 IF sub.provider_environment IS DISTINCT FROM cfg_env
 THEN RETURN jsonb_build_object('allowed',false,'publicAllowed',false,'panelAllowed',false,
   'reason','environment_mismatch','source','none','mode',null,'limits',null,'services','[]'::jsonb);END IF;

 -- Select one active paid base (latest paid upgrade wins). Original base is
 -- retained for rollback if its upgrading charge is refunded during this cycle.
 SELECT i.id INTO chosen_base FROM commercial_private.subscription_items i
 JOIN commercial_private.offer_definitions d ON d.code=i.offer_code AND d.kind='base'
 WHERE i.subscription_id=sub.id AND i.store_id=shop
  AND commercial_private.item_paid_at(i.id,today)
 ORDER BY i.starts_on DESC,i.created_at DESC,i.id DESC LIMIT 1;
 IF chosen_base IS NOT NULL THEN
  source_value:='paid';reason_value:='active';
  SELECT max(c.end_exclusive) INTO coverage_end
  FROM commercial_private.item_coverage a
  JOIN commercial_private.coverage c ON c.id=a.coverage_id
  WHERE a.subscription_item_id=chosen_base AND c.start_on<=today AND today<c.end_exclusive;
 ELSE
  SELECT g.* INTO grant_row FROM commercial_private.grants g
   JOIN commercial_private.quotes q ON q.id=g.quote_id AND q.store_id=g.store_id
    AND q.environment=cfg_env
   WHERE g.store_id=shop AND g.subscription_id=sub.id AND g.revoked_at IS NULL
    AND g.valid_from<=today AND (g.valid_until_exclusive IS NULL OR today<g.valid_until_exclusive)
   ORDER BY g.created_at DESC LIMIT 1;
  IF FOUND THEN source_value:=grant_row.kind;reason_value:='active';grant_quote:=grant_row.quote_id;
  ELSE
   reason_value:=CASE WHEN sub.status='pending' THEN 'awaiting_payment'
    ELSE 'no_verified_item_coverage' END;
   RETURN jsonb_build_object('allowed',false,'publicAllowed',false,'panelAllowed',false,
    'reason',reason_value,'source','none','mode',null,'limits',null,
    'productsUsed',(SELECT count(*) FROM public.products p WHERE p.store_id=shop),
    'services','[]'::jsonb,'activeItems','[]'::jsonb,
    'subscriptionId',sub.id,'commercialRevision',sub.commercial_revision,
    'monthlyTotalCents',sub.monthly_cents,'renewalTargetCents',sub.commercial_target_cents,
    'nextDueOn',sub.renewal_due_on);
  END IF;
 END IF;
 FOR item IN
  SELECT i.id AS item_id,d.code,d.kind,d.sales_mode,d.product_units,d.photo_units,
    d.service_key,d.dependencies,i.quantity,i.price_version,i.monthly_unit_cents
  FROM commercial_private.subscription_items i
  JOIN commercial_private.offer_definitions d ON d.code=i.offer_code
  WHERE source_value='paid' AND i.subscription_id=sub.id AND i.store_id=shop
    AND (d.kind<>'base' OR i.id=chosen_base)
    AND commercial_private.item_paid_at(i.id,today)
  UNION ALL
  SELECT NULL::uuid,d.code,d.kind,d.sales_mode,d.product_units,d.photo_units,
    d.service_key,d.dependencies,q.quantity,q.price_version,q.monthly_unit_cents
  FROM commercial_private.quote_items q
  JOIN commercial_private.offer_definitions d ON d.code=q.offer_code
  WHERE source_value<>'paid' AND q.quote_id=grant_quote
 LOOP
  active_codes:=array_append(active_codes,item.code);
  IF item.kind='base' THEN base_count:=base_count+1;mode_value:=item.sales_mode;END IF;
  IF item.kind IN ('base','expansion') THEN
   products_count:=products_count+item.product_units::bigint*item.quantity::bigint;
   photos_count:=photos_count+item.photo_units::bigint*item.quantity::bigint;
  END IF;
  active_items:=active_items||jsonb_build_array(jsonb_build_object(
   'itemId',item.item_id,'code',item.code,'kind',item.kind,'quantity',item.quantity,
   'priceVersion',item.price_version,'monthlyUnitCents',item.monthly_unit_cents));
 END LOOP;
 IF base_count<>1 OR products_count<1 OR photos_count<1 OR
  products_count>2147483647 OR photos_count>2147483647
 THEN RAISE EXCEPTION 'COMMERCIAL_ENTITLEMENT_INTEGRITY' USING errcode='42501';END IF;
 FOR item IN
  SELECT d.service_key,d.dependencies,d.sales_mode
  FROM commercial_private.subscription_items i
  JOIN commercial_private.offer_definitions d ON d.code=i.offer_code
  WHERE source_value='paid' AND i.subscription_id=sub.id AND i.store_id=shop
    AND d.kind='addon' AND commercial_private.item_paid_at(i.id,today)
  UNION ALL
  SELECT d.service_key,d.dependencies,d.sales_mode
  FROM commercial_private.quote_items q
  JOIN commercial_private.offer_definitions d ON d.code=q.offer_code
  WHERE source_value<>'paid' AND q.quote_id=grant_quote AND d.kind='addon'
 LOOP
  IF item.sales_mode IN ('any',mode_value)
   AND NOT EXISTS(SELECT 1 FROM unnest(item.dependencies) dep WHERE NOT(dep=ANY(active_codes)))
  THEN services:=array_append(services,item.service_key);END IF;
 END LOOP;
 SELECT product_count INTO used_products FROM public.personalized_usage_counters
 WHERE store_id=shop AND initialized_at IS NOT NULL;
 IF used_products IS NULL THEN
  SELECT count(*)::integer INTO used_products FROM public.products WHERE store_id=shop;
 END IF;
 RETURN jsonb_build_object(
  'allowed',true,'publicAllowed',true,'panelAllowed',true,'source',source_value,'reason',reason_value,
  'mode',mode_value,'subscriptionId',sub.id,'commercialRevision',sub.commercial_revision,
  'monthlyTotalCents',sub.monthly_cents,'renewalTargetCents',sub.commercial_target_cents,
  'limits',jsonb_build_object('products',products_count,'photos_per_product',photos_count),
  'productsUsed',used_products,'services',to_jsonb(services),'activeItems',active_items,
  'overCapacity',used_products>products_count,
  'activeUntilExclusive',CASE WHEN source_value='paid' THEN coverage_end ELSE grant_row.valid_until_exclusive END,
  'nextDueOn',sub.renewal_due_on);
END $$;
REVOKE ALL ON FUNCTION commercial_private.rights(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Read projection for authenticated owners. It never authorizes writes by itself.
CREATE FUNCTION public.commercial_access_snapshot(shop uuid,actor uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF NOT commercial_private.owner_verified(shop,actor)
 THEN RAISE EXCEPTION 'COMMERCIAL_ACCESS_SCOPE' USING errcode='42501';END IF;
 result:=commercial_private.rights(shop);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.commercial_access_snapshot(uuid,uuid)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_access_snapshot(uuid,uuid) TO service_role;

-- Close ALL old authorization semantics. No paid_until, first_due_on or
-- independent addon-contract fallback survives these read boundaries.
CREATE OR REPLACE FUNCTION public.store_access_allowed(shop uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce((commercial_private.rights(shop)->>'publicAllowed')::boolean,false)
$$;
REVOKE ALL ON FUNCTION public.store_access_allowed(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.store_access_allowed(uuid) TO service_role;

CREATE OR REPLACE FUNCTION personalized_private.billing_state(shop uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN (commercial_private.rights(shop)->>'allowed')::boolean
  THEN commercial_private.rights(shop)->>'source'
  ELSE 'unavailable' END
$$;
REVOKE ALL ON FUNCTION personalized_private.billing_state(uuid)
 FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.merchant_paid_access(shop uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.owns_store(shop) AND coalesce(
  (commercial_private.rights(shop)->>'panelAllowed')::boolean,false)
$$;
REVOKE ALL ON FUNCTION public.merchant_paid_access(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.merchant_paid_access(uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.personalized_trial_access(shop uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT commercial_private.rights(shop)->>'source'='trial'
$$;
REVOKE ALL ON FUNCTION public.personalized_trial_access(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.personalized_trial_access(uuid) TO service_role;

CREATE OR REPLACE FUNCTION ai_private.merchant_access(shop uuid,actor uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT commercial_private.owner_verified(shop,actor)
  AND coalesce((commercial_private.rights(shop)->>'panelAllowed')::boolean,false)
$$;
REVOKE ALL ON FUNCTION ai_private.merchant_access(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION ai_private.merchant_access(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION personalized_private.current_limits(shop uuid)
RETURNS TABLE(product_limit integer,photo_limit integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE state jsonb:=commercial_private.rights(shop);
BEGIN
 IF (state->>'allowed')::boolean IS DISTINCT FROM true OR state->'limits' IS NULL
 THEN RAISE EXCEPTION 'COMMERCIAL_ENTITLEMENT_DENIED' USING errcode='42501';END IF;
 RETURN QUERY SELECT (state->'limits'->>'products')::integer,
  (state->'limits'->>'photos_per_product')::integer;
END $$;
REVOKE ALL ON FUNCTION personalized_private.current_limits(uuid)
 FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.merchant_plan_limits(shop uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE state jsonb:=commercial_private.rights(shop);
BEGIN
 IF NOT public.merchant_paid_access(shop)
 THEN RAISE EXCEPTION 'COMMERCIAL_ENTITLEMENT_DENIED' USING errcode='42501';END IF;
 RETURN jsonb_build_object(
  'maxProducts',(state->'limits'->>'products')::integer,
  'maxPhotos',(state->'limits'->>'photos_per_product')::integer,
  'productCount',(state->>'productsUsed')::integer);
END $$;
REVOKE ALL ON FUNCTION public.merchant_plan_limits(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.merchant_plan_limits(uuid) TO authenticated;

-- Legacy integration readers are adapters to this single entitlement, not
-- independent subscription states. No addon provider_id check is accepted.
CREATE OR REPLACE FUNCTION public.upgrade_entitlement_allowed(shop uuid,requested_kind text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce((commercial_private.rights(shop)->>'allowed')::boolean,false)
  AND (CASE requested_kind
   WHEN 'domain' THEN 'custom_domain'
   WHEN 'google_feed' THEN 'google_shopping'
   WHEN 'erp_export' THEN 'bling'
   WHEN 'bulk_ai' THEN 'ai_usage'
   ELSE requested_kind END)=ANY(
     ARRAY(SELECT jsonb_array_elements_text(commercial_private.rights(shop)->'services')))
$$;
REVOKE ALL ON FUNCTION public.upgrade_entitlement_allowed(uuid,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.upgrade_entitlement_allowed(uuid,text) TO service_role;

-- Felipe keeps the sole product transaction. Its private reservation now reads
-- the canonical right and counter under row locks. No separate product wrapper.
CREATE OR REPLACE FUNCTION commercial_private.reserve_product_creation(
 p_store uuid,p_actor uuid,p_environment text,p_account text,p_operation uuid,p_quantity integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE state jsonb; cap integer; used integer; outstanding bigint;
 prev commercial_private.usage_reservations%ROWTYPE;
 sub_id uuid; free_grant text; reserve_id uuid;
BEGIN
 IF p_operation IS NULL OR p_quantity IS DISTINCT FROM 1
   OR NOT commercial_private.owner_verified(p_store,p_actor)
   OR NOT public.commercial_verify_account(p_environment,p_account)
   OR NOT EXISTS(SELECT 1 FROM public.platform_billing_environment cfg
    WHERE cfg.singleton AND cfg.environment=p_environment)
 THEN RAISE EXCEPTION 'COMMERCIAL_USAGE_SCOPE' USING errcode='42501'; END IF;
 -- Share Roberto's billing lock order so a refund cannot race a paid quota
 -- decision while Felipe atomically inserts a product in this transaction.
 PERFORM personalized_private.lock_shop(p_store);
 PERFORM 1 FROM public.stores WHERE id=p_store FOR UPDATE;
 state:=commercial_private.rights(p_store);
 IF (state->>'allowed')::boolean IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'COMMERCIAL_ENTITLEMENT_DENIED' USING errcode='42501';END IF;
 cap:=(state->'limits'->>'products')::integer;
 sub_id:=(state->>'subscriptionId')::uuid;
 IF state->>'source'<>'paid' THEN
  SELECT 'grant:'||g.id::text INTO free_grant FROM commercial_private.grants g
  WHERE g.store_id=p_store AND g.subscription_id=sub_id AND g.revoked_at IS NULL
    AND g.valid_from<=(now() AT TIME ZONE 'America/Sao_Paulo')::date
    AND (g.valid_until_exclusive IS NULL OR
      g.valid_until_exclusive>(now() AT TIME ZONE 'America/Sao_Paulo')::date)
  ORDER BY g.created_at DESC LIMIT 1 FOR SHARE;
  IF free_grant IS NULL THEN RAISE EXCEPTION 'COMMERCIAL_GRANT_MISSING';END IF;
  sub_id:=NULL;
 END IF;
 SELECT * INTO prev FROM commercial_private.usage_reservations r
  WHERE r.store_id=p_store AND r.environment=p_environment
   AND r.account_id=p_account AND r.operation_id=p_operation
   AND r.resource='products' FOR UPDATE;
 IF FOUND THEN
  IF prev.state='released' OR prev.quantity<>1 THEN
   RAISE EXCEPTION 'COMMERCIAL_USAGE_REPLAY_CONFLICT';END IF;
  RETURN jsonb_build_object('reservationId',prev.id,'reused',true);
 END IF;
 SELECT product_count INTO used FROM public.personalized_usage_counters
 WHERE store_id=p_store AND initialized_at IS NOT NULL FOR UPDATE;
 IF used IS NULL THEN RAISE EXCEPTION 'COMMERCIAL_METER_MISSING'; END IF;
 SELECT coalesce(sum(r.quantity),0) INTO outstanding
 FROM commercial_private.usage_reservations r WHERE r.store_id=p_store
   AND r.environment=p_environment AND r.account_id=p_account
   AND r.resource='products' AND r.state='reserved';
 IF used::bigint+outstanding+1>cap
 THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED';END IF;
 INSERT INTO commercial_private.usage_reservations(
  operation_id,store_id,environment,account_id,contract_id,grant_id,resource,quantity)
 VALUES(p_operation,p_store,p_environment,p_account,sub_id,free_grant,'products',1)
 RETURNING id INTO reserve_id;
 RETURN jsonb_build_object('reservationId',reserve_id,'reused',false,
  'usedAfter',used::bigint+outstanding+1);
END $$;
REVOKE ALL ON FUNCTION commercial_private.reserve_product_creation(uuid,uuid,text,text,uuid,integer)
 FROM PUBLIC,anon,authenticated;
-- Only the owner/Felipe SECURITY DEFINER writer can invoke this private function.
-- Keep service_role public independent reserve/commit revoked as in M09.

-- Roberto's append-only observed payment is the ONLY permitted trigger point
-- to activate a consolidated basket. The trigger runs in Roberto's transaction.
CREATE FUNCTION commercial_private.apply_verified_bundle_observation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j billing_private.jobs%ROWTYPE; op commercial_private.operations%ROWTYPE;
 q commercial_private.quotes%ROWTYPE; c commercial_private.coverage%ROWTYPE;
 f commercial_private.financial_observations%ROWTYPE; s public.subscriptions%ROWTYPE;
BEGIN
 IF NEW.contract_id IS NULL OR NEW.result<>'applied' OR
  NEW.provider_status NOT IN ('CONFIRMED','RECEIVED') OR
  coalesce(NEW.refund_done_cents,0)<>0 OR
  NEW.amount_cents<>NEW.original_amount_cents
 THEN RETURN NEW;END IF;
 SELECT * INTO j FROM billing_private.jobs WHERE id=NEW.job_id AND kind='payment';
 IF NOT FOUND THEN RETURN NEW;END IF;
 SELECT * INTO op FROM commercial_private.operations o
 WHERE o.contract_id=NEW.contract_id AND o.environment=j.environment
  AND o.account_id=j.account_id::text AND o.state IN ('reserved','pending','reconciling')
 ORDER BY o.created_at LIMIT 1 FOR UPDATE;
 IF NOT FOUND THEN RETURN NEW;END IF;
 SELECT * INTO q FROM commercial_private.quotes WHERE id=op.quote_id
  AND store_id=op.store_id AND bundle_monthly_cents=NEW.amount_cents;
 IF NOT FOUND THEN RETURN NEW;END IF;
 SELECT * INTO s FROM public.subscriptions WHERE id=op.contract_id
  AND store_id=op.store_id AND kind='plan' AND provider_environment=j.environment FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_CONTRACT_SCOPE_INVALID';END IF;
 SELECT * INTO c FROM commercial_private.coverage WHERE contract_id=s.id
   AND store_id=s.store_id AND environment=j.environment
   AND account_id=j.account_id::text AND charge_id=NEW.payment_id
   AND start_on=NEW.due_on;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_VERIFIED_COVERAGE_MISSING';END IF;
 SELECT * INTO f FROM commercial_private.financial_observations
  WHERE coverage_id=c.id AND source_job_id=NEW.job_id
    AND provider_revision=NEW.observation_sequence
    AND disposition='retain' AND state IN ('confirmed','partially_refunded');
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_VERIFIED_OBSERVATION_MISSING';END IF;
 IF NEW.due_on<op.scheduled_for THEN
  RAISE EXCEPTION 'COMMERCIAL_CHANGE_EARLY_ACTIVATION';END IF;
 -- No pro-rata and no inter-cycle partial entitlement.
 UPDATE commercial_private.subscription_items i
 SET ends_on=NEW.due_on WHERE i.subscription_id=s.id
  AND i.ends_on IS NULL AND i.starts_on<NEW.due_on;
 INSERT INTO commercial_private.subscription_items(
  subscription_id,store_id,offer_id,offer_code,price_version,quantity,
  monthly_unit_cents,monthly_line_cents,starts_on,source_operation_id,source_job_id)
 SELECT s.id,s.store_id,qi.offer_id,qi.offer_code,qi.price_version,qi.quantity,
  qi.monthly_unit_cents,qi.monthly_line_cents,NEW.due_on,op.id,NEW.job_id
 FROM commercial_private.quote_items qi WHERE qi.quote_id=q.id;
 UPDATE commercial_private.operations SET state='confirmed',updated_at=clock_timestamp()
 WHERE id=op.id;
 -- Commercial price, not a payment fact. Roberto retains provider and invoice authority.
 UPDATE public.subscriptions SET monthly_cents=q.bundle_monthly_cents WHERE id=s.id;
 -- Trial cannot silently revive after a refund of a subsequently paid month.
 UPDATE commercial_private.grants SET revoked_at=clock_timestamp()
 WHERE store_id=s.store_id AND kind='trial' AND revoked_at IS NULL;
 INSERT INTO commercial_private.audit(store_id,operation_id,event_type,details)
 VALUES(s.store_id,op.id,'bundle_activated',
  jsonb_build_object('sourceJobId',NEW.job_id,'dueOn',NEW.due_on));
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION commercial_private.apply_verified_bundle_observation()
 FROM PUBLIC,anon,authenticated,service_role;
-- Alphabetical trigger order: Roberto's source-projection executes before this.
CREATE TRIGGER zz_adao_activate_verified_bundle
 AFTER INSERT ON billing_private.observations FOR EACH ROW
 EXECUTE FUNCTION commercial_private.apply_verified_bundle_observation();
COMMIT;
