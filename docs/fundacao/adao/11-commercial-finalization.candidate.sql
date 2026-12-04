-- ADÃO M04 CANDIDATE. Execute ONLY in a disposable PG17 with EVA canonical
-- schema + ROBERTO billing-durable/reconciliation/control + ADÃO 07 applied.
-- This is not a production migration. No new subscription, charge, wallet or stock authority.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='45s';

-- Versioned terms remain immutable in offers; stop/sale/current price are operational.
CREATE TABLE commercial_private.offer_availability (
 service_code text PRIMARY KEY,
 current_offer_id uuid NOT NULL UNIQUE REFERENCES commercial_private.offers(id),
 sales_enabled boolean NOT NULL DEFAULT false,
 feature_enabled boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (length(service_code) BETWEEN 1 AND 80)
);
CREATE FUNCTION commercial_private.check_offer_policy() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM commercial_private.offers o
  WHERE o.id=NEW.current_offer_id AND o.service_code=NEW.service_code) THEN
  RAISE EXCEPTION 'COMMERCIAL_OFFER_POLICY_SCOPE'; END IF;
 -- Never bypass the existing live addon_catalog sale controls.
 IF NEW.service_code IN ('domain','bulk_ai','erp_export','google_feed') AND NEW.sales_enabled
 AND NOT EXISTS (SELECT 1 FROM public.addon_catalog a WHERE a.kind=NEW.service_code
  AND a.public_sale_enabled AND a.feature_enabled AND a.monthly_cents IS NOT NULL
  AND a.monthly_cents=(SELECT unit_cents FROM commercial_private.offers WHERE id=NEW.current_offer_id))
 THEN RAISE EXCEPTION 'COMMERCIAL_ADDON_POLICY_DISABLED'; END IF;
 NEW.updated_at=clock_timestamp(); RETURN NEW;
END $$;
CREATE TRIGGER commercial_offer_policy_validate BEFORE INSERT OR UPDATE ON commercial_private.offer_availability
 FOR EACH ROW EXECUTE FUNCTION commercial_private.check_offer_policy();
ALTER TABLE commercial_private.offer_availability ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON commercial_private.offer_availability FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON commercial_private.offer_availability TO service_role;

-- Treat legacy offers.sellable/feature_enabled as deprecated fixed snapshots.
CREATE OR REPLACE FUNCTION public.commercial_read_offer(p_offer uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT to_jsonb(o) || jsonb_build_object('sellable',coalesce(p.sales_enabled,false) AND p.current_offer_id=o.id,
 'feature_enabled',coalesce(p.feature_enabled,false))
 FROM commercial_private.offers o LEFT JOIN commercial_private.offer_availability p
  ON p.service_code=o.service_code WHERE o.id=p_offer
$$;
-- Quote authority lives in SQL: no client price, contract or persisted quote supplied.
CREATE FUNCTION commercial_private.issue_quote(p_store uuid,p_actor uuid,p_environment text,p_account text,
 p_offer uuid,p_quantity integer,p_expires_on date) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE selected_offer commercial_private.offers%ROWTYPE; quote_id uuid;
BEGIN
 IF p_quantity IS NULL OR p_quantity<1 OR p_quantity>10000 OR p_expires_on IS NULL
  OR p_expires_on < (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date
  OR p_expires_on > (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date + 7
  OR p_environment NOT IN ('sandbox','production')
  OR NOT EXISTS(SELECT 1 FROM public.stores s WHERE s.id=p_store AND s.owner_id=p_actor AND s.suspended_at IS NULL)
  OR NOT public.commercial_verify_account(p_environment,p_account)
 THEN RAISE EXCEPTION 'COMMERCIAL_QUOTE_UNAVAILABLE';END IF;
 -- Lock policy to serialize with price-version activation and sales pause.
 SELECT offer_row.* INTO selected_offer FROM commercial_private.offers AS offer_row JOIN commercial_private.offer_availability a
  ON a.current_offer_id=offer_row.id AND a.service_code=offer_row.service_code
 WHERE offer_row.id=p_offer AND a.sales_enabled AND a.feature_enabled FOR SHARE OF a;
 IF NOT FOUND OR p_quantity NOT BETWEEN selected_offer.min_quantity AND selected_offer.max_quantity OR
 (selected_offer.cycle='MONTHLY' AND p_quantity<>1) THEN RAISE EXCEPTION 'COMMERCIAL_QUOTE_UNAVAILABLE';END IF;
 INSERT INTO commercial_private.quotes(store_id,actor_id,offer_id,service_code,price_version,
  environment,account_id,currency,cycle,quantity,unit_cents,total_cents,limits,issued_on,expires_on)
 VALUES(p_store,p_actor,selected_offer.id,selected_offer.service_code,selected_offer.price_version,p_environment,p_account,
  selected_offer.currency,selected_offer.cycle,p_quantity,selected_offer.unit_cents,selected_offer.unit_cents::bigint*p_quantity,selected_offer.limits,
  (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date,p_expires_on)
 RETURNING id INTO quote_id;
 INSERT INTO commercial_private.audit(store_id,event_type,details)
 VALUES(p_store,'quote_issued',jsonb_build_object('quoteId',quote_id,'offerId',selected_offer.id));
 RETURN quote_id;
END $$;
CREATE FUNCTION public.commercial_create_quote(p_store uuid,p_actor uuid,p_environment text,p_account text,
 p_offer uuid,p_quantity integer,p_expires_on date) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $$
 SELECT jsonb_build_object('quoteId',commercial_private.issue_quote(p_store,p_actor,p_environment,p_account,
 p_offer,p_quantity,p_expires_on))
$$;
REVOKE ALL ON FUNCTION commercial_private.issue_quote(uuid,uuid,text,text,uuid,integer,date) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.commercial_create_quote(uuid,uuid,text,text,uuid,integer,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION commercial_private.issue_quote(uuid,uuid,text,text,uuid,integer,date) TO service_role;
GRANT EXECUTE ON FUNCTION public.commercial_create_quote(uuid,uuid,text,text,uuid,integer,date) TO service_role;

-- DO NOT guess a historic account. A source binding requires a finance job containing
-- verified Asaas evidence for this contract/payment AND an existing economic charge.
CREATE TABLE commercial_private.contract_bindings(
 contract_id uuid PRIMARY KEY,store_id uuid NOT NULL,environment text NOT NULL,
 account_id uuid NOT NULL,source_job_id bigint NOT NULL REFERENCES billing_private.observations(job_id),
 verified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(source_job_id),
 FOREIGN KEY(contract_id,store_id) REFERENCES public.subscriptions(id,store_id),
 FOREIGN KEY(environment,account_id) REFERENCES billing_private.accounts(environment,account_id),
 UNIQUE(contract_id,store_id,environment,account_id)
);
CREATE FUNCTION commercial_private.bind_verified_contract(p_contract uuid,p_job bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE k record;
BEGIN
 SELECT s.id,s.store_id,s.provider_environment,j.environment,j.account_id
 INTO k FROM billing_private.observations f JOIN billing_private.jobs j ON j.id=f.job_id
 JOIN public.subscriptions s ON s.id=f.contract_id AND s.provider_environment=j.environment
 JOIN public.billing_charges ch ON ch.entitlement_id=s.id AND ch.store_id=s.store_id
 AND ch.provider_payment_id=f.payment_id
 WHERE f.job_id=p_job AND f.contract_id=p_contract AND f.result='applied'
 FOR UPDATE OF s;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_CONTRACT_EVIDENCE_MISSING';END IF;
 INSERT INTO commercial_private.contract_bindings(contract_id,store_id,environment,account_id,source_job_id)
 VALUES(k.id,k.store_id,k.environment,k.account_id,p_job)
 ON CONFLICT(contract_id) DO NOTHING;
 IF NOT EXISTS(SELECT 1 FROM commercial_private.contract_bindings b WHERE b.contract_id=k.id
  AND b.store_id=k.store_id AND b.environment=k.environment AND b.account_id=k.account_id)
 THEN RAISE EXCEPTION 'COMMERCIAL_ACCOUNT_IDENTITY_CONFLICT';END IF;
 RETURN true;
END $$;
ALTER TABLE commercial_private.contract_bindings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON commercial_private.contract_bindings FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON commercial_private.contract_bindings TO service_role;
REVOKE ALL ON FUNCTION commercial_private.bind_verified_contract(uuid,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION commercial_private.bind_verified_contract(uuid,bigint) TO service_role;

-- billing_private.observations is the sole financial authority.
-- Roberto's trigger is the ONLY writer of coverage and the commercial projection;
-- Adão reads and verifies that existing, source-linked projection.
-- Verified source-only account binding; no invoice or finance status write.
CREATE FUNCTION public.commercial_bind_verified_contract(
 p_contract uuid,p_job bigint,p_store uuid,p_environment text,p_account text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM billing_private.observations f
  JOIN billing_private.jobs j ON j.id=f.job_id
  JOIN public.subscriptions s ON s.id=f.contract_id AND s.store_id=p_store
    AND s.provider_environment=j.environment
  JOIN public.billing_charges c ON c.entitlement_id=s.id AND c.store_id=s.store_id
   AND c.provider_payment_id=f.payment_id
  WHERE f.job_id=p_job AND f.contract_id=p_contract AND f.result='applied'
   AND j.environment=p_environment AND j.account_id::text=p_account)
 THEN RAISE EXCEPTION 'COMMERCIAL_BIND_SOURCE_DENIED';END IF;
 RETURN commercial_private.bind_verified_contract(p_contract,p_job);
END $$;
REVOKE ALL ON FUNCTION public.commercial_bind_verified_contract(uuid,bigint,uuid,text,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_bind_verified_contract(uuid,bigint,uuid,text,text)
 TO service_role;

CREATE FUNCTION commercial_private.current_financial_evidence(
 p_store uuid,p_environment text,p_account text)
RETURNS TABLE(contract_id uuid,charge_id text,source_job_id bigint,revision bigint,observed_at timestamptz,
 financial_state text,disposition text,gross_cents integer,refunded_cents integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT latest.contract_id,latest.charge_id,latest.job_id,latest.observation_sequence,latest.observed_at,
 CASE WHEN latest.adjudication_code IS NOT NULL THEN 'pending'
      WHEN latest.provider_status IN ('CONFIRMED','RECEIVED') THEN 'confirmed'
      WHEN latest.provider_status='PARTIALLY_REFUNDED' THEN 'partially_refunded'
      WHEN latest.provider_status='REFUNDED' THEN 'refunded'
      WHEN latest.provider_status IN ('CHARGEBACK_DISPUTE','CHARGEBACK_REQUESTED','AWAITING_CHARGEBACK_REVERSAL') THEN 'disputed'
      ELSE 'pending' END,
 CASE WHEN latest.adjudication_code IS NULL
       AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(latest.refund_items) item WHERE item->>'status'='PENDING')
       AND latest.result='applied' AND latest.charge_status='paid'
       AND latest.provider_status IN ('CONFIRMED','RECEIVED') AND coalesce(latest.refund_done_cents,0)=0 THEN 'retain'
      WHEN latest.result='applied' AND latest.provider_status='REFUNDED'
       AND latest.refund_done_cents=latest.amount_cents THEN 'revoke'
      ELSE 'review' END,
 latest.amount_cents,coalesce(latest.refund_done_cents,0)
 FROM (
  SELECT DISTINCT ON (s.id,ch.provider_payment_id)
   s.id AS contract_id,ch.provider_payment_id AS charge_id,f.job_id,f.observation_sequence,f.observed_at,
   f.provider_status,f.result,f.amount_cents,f.refund_done_cents,f.adjudication_code,f.refund_items,ch.status AS charge_status
  FROM public.subscriptions s
  JOIN commercial_private.contract_bindings b ON b.contract_id=s.id AND b.store_id=s.store_id
   AND b.environment=p_environment AND b.account_id::text=p_account
  JOIN public.billing_charges ch ON ch.entitlement_id=s.id AND ch.store_id=s.store_id
  JOIN billing_private.observations f ON f.contract_id=s.id AND f.payment_id=ch.provider_payment_id
  JOIN billing_private.jobs j ON j.id=f.job_id AND j.environment=b.environment AND j.account_id=b.account_id
  WHERE s.store_id=p_store AND s.provider_environment=p_environment
  ORDER BY s.id,ch.provider_payment_id,f.observation_sequence DESC
 ) latest
$$;
REVOKE ALL ON FUNCTION commercial_private.current_financial_evidence(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION commercial_private.current_financial_evidence(uuid,text,text) TO service_role;

-- Roberto's fenced writer supplies the source observation ID explicitly.
-- SQLSTATE 428C9 forbids inserting into a GENERATED ALWAYS column.
ALTER TABLE commercial_private.financial_observations
 ADD COLUMN source_job_id bigint NOT NULL,
 ADD CONSTRAINT commercial_projection_source_job_fk FOREIGN KEY(source_job_id)
  REFERENCES billing_private.observations(job_id),
 ADD CONSTRAINT commercial_projection_source_job_unique UNIQUE(source_job_id);
-- Review/dispute observations must remain visible, but cannot silently grant paid access.
CREATE FUNCTION commercial_private.check_projection_source() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF NEW.evidence_id IS DISTINCT FROM 'roberto-observation:' || NEW.source_job_id::text
  OR NOT EXISTS (SELECT 1 FROM billing_private.observations f
    JOIN billing_private.jobs j ON j.id=f.job_id AND j.kind='payment'
    JOIN commercial_private.coverage c ON c.id=NEW.coverage_id
    JOIN public.subscriptions s ON s.id=c.contract_id AND s.store_id=c.store_id
     AND s.provider_environment=c.environment
    JOIN public.billing_charges ch ON ch.provider_payment_id=c.charge_id
     AND ch.entitlement_id=s.id AND ch.store_id=s.store_id
     AND ch.due_on=f.due_on AND ch.amount_cents=f.amount_cents
    JOIN commercial_private.contract_bindings b ON b.contract_id=s.id
     AND b.store_id=s.store_id AND b.environment=c.environment
     AND b.account_id::text=c.account_id
    WHERE f.job_id=NEW.source_job_id AND f.contract_id=c.contract_id
     AND f.payment_id=c.charge_id AND j.environment=c.environment
     AND j.account_id::text=c.account_id
     AND f.observation_sequence=NEW.provider_revision
     AND f.observed_at=NEW.observed_at AND f.amount_cents=NEW.gross_cents
     AND coalesce(f.refund_done_cents,0)<=NEW.refunded_cents
     AND f.result IN ('applied','observed','review')
     AND (NEW.disposition<>'retain' OR (
       f.result='applied' AND f.adjudication_code IS NULL
       AND f.provider_status IN ('CONFIRMED','RECEIVED')
       AND coalesce(f.refund_done_cents,0)=0
       AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(f.refund_items) item
        WHERE item->>'status'='PENDING'))))
 THEN RAISE EXCEPTION 'COMMERCIAL_PROJECTION_SOURCE_INVALID'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER commercial_projection_source_guard
 BEFORE INSERT ON commercial_private.financial_observations
 FOR EACH ROW EXECUTE FUNCTION commercial_private.check_projection_source();
REVOKE ALL ON FUNCTION commercial_private.check_projection_source() FROM PUBLIC,anon,authenticated,service_role;
-- The source is auditable; no write grants for service_role on projection/coverage.
REVOKE INSERT,UPDATE,DELETE ON commercial_private.coverage,
 commercial_private.financial_observations FROM service_role;

-- Revalidate current terms for each contract using the existing term authorities.
CREATE FUNCTION public.commercial_read_contracts(p_store uuid,p_environment text,p_account text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object(
 'id',s.id,'storeId',s.store_id,'serviceCode',s.kind,
 'provider',jsonb_build_object('environment',s.provider_environment,'accountId',b.account_id),
 'status',s.status,'financialState',coalesce((SELECT f.financial_state
 FROM commercial_private.current_financial_evidence(p_store,p_environment,p_account) f
 WHERE f.contract_id=s.id ORDER BY f.revision DESC LIMIT 1),'pending'),
 'cycle',s.cycle,'contractedCents',s.monthly_cents,'priceVersion',coalesce(t.price_table_version,'legacy-unverified'),
 'providerId',s.provider_id,'paidUntil',s.paid_until,
 'cancellationRequestedAt',s.cancellation_requested_at,'renewalDisabledAt',s.cancellation_requested_at,
 'cancellationEffectiveOn',s.canceled_at::date,'administrativeSuspended',st.suspended_at IS NOT NULL,
 'delinquent',s.status='late','graceThrough',s.grace_until,'renewalDueOn',s.renewal_due_on,
 'limits',CASE WHEN t.kind='plan' THEN jsonb_build_object('products',t.max_products,'photos_per_product',t.max_photos_per_product)
 WHEN t.kind='video' THEN jsonb_build_object('videos',t.max_videos,'video_views',t.max_views_per_cycle)
 ELSE '{}'::jsonb END)), '[]'::jsonb)
 FROM public.subscriptions s
 JOIN commercial_private.contract_bindings b ON b.contract_id=s.id AND b.store_id=s.store_id
 AND b.environment=p_environment AND b.account_id::text=p_account
 JOIN public.stores st ON st.id=s.store_id
 LEFT JOIN public.personalized_contract_state pcs ON pcs.contract_id=s.id AND pcs.store_id=s.store_id
 LEFT JOIN public.personalized_contract_terms t ON t.id=pcs.active_terms_id AND t.contract_id=s.id
 WHERE s.store_id=p_store AND s.provider_environment=p_environment
$$;
REVOKE ALL ON FUNCTION public.commercial_read_contracts(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_read_contracts(uuid,text,text) TO service_role;

-- Per-contract legacy fallback, never a global "store allowed" statement. Coverage
-- requires a real paid charge and verified contract/account source.  Not a migration
-- of old contracts that lack identity evidence; those stay with current legacy RPCs.
CREATE FUNCTION public.commercial_verify_legacy_contract(p_store uuid,p_contract uuid,p_environment text,p_account text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.subscriptions s
  JOIN commercial_private.contract_bindings b ON b.contract_id=s.id AND b.store_id=s.store_id
  JOIN public.billing_charges ch ON ch.entitlement_id=s.id AND ch.store_id=s.store_id AND ch.status='paid'
  JOIN commercial_private.coverage cv ON cv.contract_id=s.id AND cv.store_id=s.store_id
   AND cv.charge_id=ch.provider_payment_id AND cv.environment=p_environment AND cv.account_id=p_account
  JOIN LATERAL (SELECT f.state,f.disposition,f.provider_revision FROM commercial_private.financial_observations f
   WHERE f.coverage_id=cv.id ORDER BY f.provider_revision DESC LIMIT 1) projection ON true
  WHERE s.id=p_contract AND s.store_id=p_store AND s.provider_environment=p_environment
   AND b.environment=p_environment AND b.account_id::text=p_account
   AND s.provider_id IS NOT NULL AND s.paid_until >= (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date
   AND cv.start_on <= (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date
   AND cv.end_exclusive > (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date
   AND projection.state='confirmed' AND projection.disposition='retain'
   AND NOT EXISTS(SELECT 1 FROM billing_private.observations later
     JOIN billing_private.jobs lj ON lj.id=later.job_id
      AND lj.environment=p_environment AND lj.account_id::text=p_account
     WHERE later.contract_id=s.id AND later.payment_id=ch.provider_payment_id
      AND later.observation_sequence>projection.provider_revision))
$$;
REVOKE ALL ON FUNCTION public.commercial_verify_legacy_contract(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_verify_legacy_contract(uuid,uuid,text,text) TO service_role;

-- Existing grants only. Each free benefit is identified as such and NEVER revenue.
-- PIlots keep their feature gate via the existing SQL authorization RPC.
CREATE OR REPLACE FUNCTION public.commercial_read_grants(p_store uuid,p_environment text,p_account text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF NOT public.commercial_verify_account(p_environment,p_account) THEN
  RAISE EXCEPTION 'COMMERCIAL_ACCOUNT_UNVERIFIED';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.stores WHERE id=p_store AND suspended_at IS NULL) THEN RETURN '[]'::jsonb;END IF;
 SELECT coalesce(jsonb_agg(g), '[]'::jsonb) INTO result FROM (
  SELECT jsonb_build_object('id',tr.terms_id,'storeId',tr.store_id,'serviceCode','plan',
   'provider',jsonb_build_object('environment',p_environment,'accountId',p_account),
   'kind','trial','startsOn',(tr.started_at AT TIME ZONE 'America/Sao_Paulo')::date,
   'endExclusive',(tr.ends_at AT TIME ZONE 'America/Sao_Paulo')::date,
   'revoked',false,'audited',true,'limits',jsonb_build_object('products',t.max_products,'photos_per_product',t.max_photos_per_product)) g
   FROM public.personalized_trials tr JOIN public.personalized_contract_terms t ON t.id=tr.terms_id AND t.store_id=tr.store_id
   JOIN public.subscriptions s ON s.id=tr.contract_id AND s.provider_environment=p_environment
   WHERE tr.store_id=p_store AND tr.revoked_at IS NULL AND tr.started_at<=clock_timestamp()
    AND tr.ends_at>clock_timestamp() AND public.personalized_trial_access(p_store)
  UNION ALL
  SELECT jsonb_build_object('id',lc.store_id,'storeId',lc.store_id,'serviceCode','plan',
   'provider',jsonb_build_object('environment',p_environment,'accountId',p_account),
   'kind','legacy_lifetime','startsOn',(lc.granted_at AT TIME ZONE 'America/Sao_Paulo')::date,
   'endExclusive',NULL,'revoked',false,'audited',true,
   'limits',jsonb_build_object('products',lc.max_products,'photos_per_product',lc.max_photos_per_product))
   FROM public.legacy_lifetime_grants lc WHERE lc.store_id=p_store AND lc.revoked_at IS NULL
    AND public.store_access_allowed(p_store)
  UNION ALL
  SELECT jsonb_build_object('id',c.terms_id,'storeId',c.store_id,'serviceCode','plan',
   'provider',jsonb_build_object('environment',p_environment,'accountId',p_account),
   'kind','courtesy','startsOn',(c.granted_at AT TIME ZONE 'America/Sao_Paulo')::date,
   'endExclusive',c.valid_until+1,'revoked',false,'audited',true,
   'limits',jsonb_build_object('products',t.max_products,'photos_per_product',t.max_photos_per_product))
   FROM control_private.store_courtesies c
   JOIN public.personalized_contract_terms t ON t.id=c.terms_id AND t.store_id=c.store_id
   WHERE c.store_id=p_store AND c.revoked_at IS NULL
    AND c.valid_until >= (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date
    AND public.store_access_allowed(p_store)
  UNION ALL
  SELECT jsonb_build_object('id',p.store_id::text||':'||p.kind,'storeId',p.store_id,'serviceCode',p.kind,
   'provider',jsonb_build_object('environment',p_environment,'accountId',p_account),
   'kind','pilot','startsOn',(p.created_at AT TIME ZONE 'America/Sao_Paulo')::date,
   'endExclusive',(p.expires_at AT TIME ZONE 'America/Sao_Paulo')::date,
   'revoked',false,'audited',true,'limits','{}'::jsonb)
   FROM public.store_addon_pilots p WHERE p.store_id=p_store AND p.expires_at>clock_timestamp()
    AND public.upgrade_entitlement_allowed(p_store,p.kind)
 ) candidates;
 RETURN result;
END $$;

-- Counters already maintained in the current database. Return NO meter if absent;
-- AI wallet balances are money, not resource unit counters. Additional storage/video meters
-- require a separate provider-approved unit policy; no fabricated zeros.
CREATE OR REPLACE FUNCTION public.commercial_read_usage(p_store uuid,p_environment text,p_account text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(row), '[]'::jsonb) FROM (
  SELECT jsonb_build_object('storeId',p_store,
   'provider',jsonb_build_object('environment',p_environment,'accountId',p_account),
   'resource','products','used',c.product_count,'version',c.updated_at::text) row
  FROM public.personalized_usage_counters c WHERE c.store_id=p_store AND c.initialized_at IS NOT NULL
  UNION ALL
  SELECT jsonb_build_object('storeId',p_store,
   'provider',jsonb_build_object('environment',p_environment,'accountId',p_account),
   'resource','photos_per_product','used',max(p.photo_count),'version',max(p.updated_at)::text)
  FROM public.personalized_product_photo_usage p WHERE p.store_id=p_store HAVING count(*)>0
  UNION ALL
  SELECT jsonb_build_object('storeId',p_store,
   'provider',jsonb_build_object('environment',p_environment,'accountId',p_account),
   'resource','videos','used',c.video_slots,'version',c.updated_at::text)
  FROM public.personalized_usage_counters c WHERE c.store_id=p_store AND c.initialized_at IS NOT NULL
 ) meters
$$;

-- Commit/release RPCs do not write products or counters themselves. Felipe MUST call
-- commit in the same PostgreSQL transaction as creating the product; a separate HTTP
-- request cannot prove that atomicity. Release does not permit resurrecting committed use.
CREATE FUNCTION commercial_private.commit_product_usage(p_reservation uuid,p_operation uuid,p_product uuid,p_actor uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE reservation commercial_private.usage_reservations%ROWTYPE;
BEGIN
 SELECT * INTO reservation FROM commercial_private.usage_reservations
  WHERE id=p_reservation AND operation_id=p_operation FOR UPDATE;
 IF NOT FOUND OR reservation.resource<>'products' OR reservation.quantity<>1
 OR NOT EXISTS(SELECT 1 FROM public.stores WHERE id=reservation.store_id AND owner_id=p_actor AND suspended_at IS NULL)
 THEN RAISE EXCEPTION 'COMMERCIAL_USAGE_COMMIT_DENIED';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.products WHERE id=p_product AND store_id=reservation.store_id
  AND xmin::text = ((txid_current() % 4294967296)::bigint)::text)
 THEN RAISE EXCEPTION 'COMMERCIAL_PRODUCT_MISSING';END IF;
 IF reservation.state='committed' THEN RETURN true; END IF;
 IF reservation.state<>'reserved' THEN RAISE EXCEPTION 'COMMERCIAL_USAGE_REVERSED';END IF;
 -- Existing product counter must have been updated by the existing product trigger.
 IF NOT EXISTS(SELECT 1 FROM public.personalized_usage_counters WHERE store_id=reservation.store_id
 AND product_count >= (SELECT count(*) FROM public.products WHERE store_id=reservation.store_id))
 THEN RAISE EXCEPTION 'COMMERCIAL_PRODUCT_COUNTER_OUT_OF_SYNC';END IF;
 UPDATE commercial_private.usage_reservations SET state='committed' WHERE id=p_reservation;
 RETURN true;
END $$;
CREATE FUNCTION commercial_private.release_usage(p_reservation uuid,p_operation uuid,p_actor uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE reservation commercial_private.usage_reservations%ROWTYPE;
BEGIN
 SELECT * INTO reservation FROM commercial_private.usage_reservations
 WHERE id=p_reservation AND operation_id=p_operation FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.stores WHERE id=reservation.store_id AND owner_id=p_actor)
 THEN RAISE EXCEPTION 'COMMERCIAL_USAGE_RELEASE_DENIED';END IF;
 IF reservation.state='committed' THEN RAISE EXCEPTION 'COMMERCIAL_USAGE_ALREADY_COMMITTED';END IF;
 IF reservation.state='released' THEN RETURN true;END IF;
 UPDATE commercial_private.usage_reservations SET state='released' WHERE id=p_reservation;
 RETURN true;
END $$;
CREATE FUNCTION public.commercial_commit_product_usage(p_reservation uuid,p_operation uuid,p_product uuid,p_actor uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $$
 SELECT commercial_private.commit_product_usage(p_reservation,p_operation,p_product,p_actor)
$$;
CREATE FUNCTION public.commercial_release_usage(p_reservation uuid,p_operation uuid,p_actor uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $$
 SELECT commercial_private.release_usage(p_reservation,p_operation,p_actor)
$$;
REVOKE ALL ON FUNCTION commercial_private.commit_product_usage(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION commercial_private.release_usage(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.commercial_commit_product_usage(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.commercial_release_usage(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION commercial_private.commit_product_usage(uuid,uuid,uuid,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION commercial_private.release_usage(uuid,uuid,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.commercial_commit_product_usage(uuid,uuid,uuid,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.commercial_release_usage(uuid,uuid,uuid) TO service_role;

-- Felipe's single product mutation: capacity reservation + existing save + confirmation
-- in ONE PostgreSQL transaction; physical stock remains Felipe's own authority.
ALTER TABLE commercial_private.usage_reservations
 ADD COLUMN product_id uuid,
 ADD COLUMN request_fingerprint text,
 ADD CONSTRAINT commercial_product_fingerprint_pair
  CHECK ((product_id IS NULL)=(request_fingerprint IS NULL)),
 ADD CONSTRAINT commercial_product_fingerprint_shape
  CHECK (request_fingerprint IS NULL OR request_fingerprint ~ '^[a-f0-9]{32}$');
CREATE UNIQUE INDEX commercial_product_reservation_once ON
 commercial_private.usage_reservations(store_id,resource,product_id)
 WHERE product_id IS NOT NULL;

CREATE FUNCTION public.commercial_save_catalog_product_atomic(
 p_store uuid,p_actor uuid,p_product uuid,p_category uuid,p_name text,p_description text,
 p_price integer,p_photos text[],p_options jsonb,p_sku text,p_barcode text,
 p_promotional integer,p_cost integer,p_operation uuid,p_create boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE existing_product boolean; past commercial_private.usage_reservations%ROWTYPE;
 reservation_id uuid; current_environment text; current_account text; receipt jsonb;
 fingerprint text;
BEGIN
 IF p_store IS NULL OR p_actor IS NULL OR p_product IS NULL OR p_operation IS NULL
  OR p_create IS NULL OR (SELECT auth.uid()) IS DISTINCT FROM p_actor
  OR NOT public.owns_store(p_store)
 THEN RAISE EXCEPTION 'COMMERCIAL_PRODUCT_ACTOR_DENIED'; END IF;
 PERFORM 1 FROM public.stores WHERE id=p_store AND owner_id=p_actor
  AND suspended_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_PRODUCT_STORE_SUSPENDED'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_product::text,0));
 SELECT EXISTS(SELECT 1 FROM public.products WHERE id=p_product AND store_id=p_store)
 INTO existing_product;
 fingerprint:=md5(jsonb_build_object('store',p_store,'actor',p_actor,'product',p_product,
  'category',p_category,'name',p_name,'description',p_description,'price',p_price,
  'photos',p_photos,'options',p_options,'sku',p_sku,'barcode',p_barcode,
  'promotional',p_promotional,'cost',p_cost)::text);
 IF NOT p_create THEN
  IF NOT existing_product THEN RAISE EXCEPTION 'COMMERCIAL_PRODUCT_NOT_FOUND'; END IF;
  PERFORM public.save_catalog_product_cost(p_store,p_product,p_category,p_name,p_description,
   p_price,p_photos,p_options,p_sku,p_barcode,p_promotional,p_cost);
  RETURN jsonb_build_object('productId',p_product,'created',false,'reused',false);
 END IF;
 -- Same operation ID with a different payload/product is a conflict.
 SELECT * INTO past FROM commercial_private.usage_reservations
  WHERE store_id=p_store AND operation_id=p_operation AND resource='products' FOR UPDATE;
 IF FOUND THEN
  IF past.product_id IS DISTINCT FROM p_product
    OR past.request_fingerprint IS DISTINCT FROM fingerprint OR past.state<>'committed'
  THEN RAISE EXCEPTION 'COMMERCIAL_PRODUCT_OPERATION_CONFLICT';END IF;
  IF NOT existing_product THEN RAISE EXCEPTION 'COMMERCIAL_PRODUCT_REPLAY_MISSING';END IF;
  RETURN jsonb_build_object('productId',p_product,'created',true,'reused',true,'reservationId',past.id);
 END IF;
 IF existing_product THEN RAISE EXCEPTION 'COMMERCIAL_PRODUCT_ALREADY_EXISTS'; END IF;
 -- The existing verified plan and meter remain authoritative until coordinated cutover.
 SELECT cfg.environment,ba.account_id::text INTO current_environment,current_account
 FROM public.platform_billing_environment cfg JOIN billing_private.accounts ba
  ON ba.environment=cfg.environment WHERE cfg.singleton;
 IF current_environment IS NULL OR current_account IS NULL THEN RAISE EXCEPTION 'COMMERCIAL_ACCOUNT_UNVERIFIED';END IF;
 receipt:=commercial_private.reserve_product_creation(p_store,p_actor,current_environment,
  current_account,p_operation,1);
 reservation_id:=(receipt->>'reservationId')::uuid;
 UPDATE commercial_private.usage_reservations
  SET product_id=p_product,request_fingerprint=fingerprint
  WHERE id=reservation_id AND store_id=p_store AND operation_id=p_operation
   AND state='reserved' AND product_id IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_RESERVATION_REUSE_DENIED';END IF;
 PERFORM public.save_catalog_product_cost(p_store,p_product,p_category,p_name,p_description,
  p_price,p_photos,p_options,p_sku,p_barcode,p_promotional,p_cost);
 IF public.store_access_allowed(p_store) IS NOT TRUE OR
    commercial_private.commit_product_usage(reservation_id,p_operation,p_product,p_actor) IS NOT TRUE
 THEN RAISE EXCEPTION 'COMMERCIAL_PRODUCT_COMMIT_DENIED';END IF;
 RETURN jsonb_build_object('productId',p_product,'created',true,'reused',false,'reservationId',reservation_id);
END $$;
REVOKE ALL ON FUNCTION public.commercial_save_catalog_product_atomic(
 uuid,uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,uuid,boolean)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.commercial_save_catalog_product_atomic(
 uuid,uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,uuid,boolean)
 TO authenticated;
-- Forbid the legacy two-call product reservation/commit path after candidate installation.
REVOKE EXECUTE ON FUNCTION public.commercial_reserve_product_creation(uuid,uuid,text,text,uuid,integer),
 public.commercial_commit_product_usage(uuid,uuid,uuid,uuid),
 commercial_private.reserve_product_creation(uuid,uuid,text,text,uuid,integer),
 commercial_private.commit_product_usage(uuid,uuid,uuid,uuid) FROM service_role;

-- Commercial operation transition demands previously verified source evidence for confirmation.
CREATE FUNCTION public.commercial_transition_operation(p_store uuid,p_actor uuid,p_environment text,p_account text,
 p_operation uuid,p_expected text,p_next text,p_evidence text) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE r commercial_private.operations%ROWTYPE;
BEGIN
 SELECT * INTO r FROM commercial_private.operations WHERE id=p_operation AND store_id=p_store
  AND actor_id=p_actor AND environment=p_environment AND account_id=p_account FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_OPERATION_NOT_FOUND';END IF;
 IF r.state=p_next THEN RETURN true;END IF;
 IF r.state<>p_expected OR NOT (
  (p_expected='reserved' AND p_next IN ('pending','reconciling','failed')) OR
  (p_expected='pending' AND p_next IN ('reconciling','failed')) OR
  (p_expected='reconciling' AND p_next IN ('pending','failed','confirmed')) OR
  (p_expected='pending' AND p_next='confirmed'))
 THEN RAISE EXCEPTION 'COMMERCIAL_OPERATION_TRANSITION_INVALID';END IF;
 -- Only Roberto's fenced financial observation may confirm the operation.
 IF p_next='confirmed' THEN RAISE EXCEPTION 'COMMERCIAL_PAYMENT_EVIDENCE_REQUIRED';END IF;
 UPDATE commercial_private.operations SET state=p_next,updated_at=clock_timestamp() WHERE id=r.id;
 INSERT INTO commercial_private.audit(store_id,operation_id,event_type)
 VALUES(p_store,p_operation,'operation_'||p_next);
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.commercial_transition_operation(uuid,uuid,text,text,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_transition_operation(uuid,uuid,text,text,uuid,text,text,text) TO service_role;


-- All finance facts below are read DIRECTLY from Roberto's authoritative ledger.
-- The most recent observation (including review/dispute) overrides old settled
-- evidence. No copying financial status to a parallel commercial table.
-- Roberto is the only publisher of commercial_private.coverage and
-- commercial_private.financial_observations. This SQL ONLY checks the source.
CREATE FUNCTION public.commercial_verify_projected_charge(p_job bigint,p_store uuid,p_contract uuid,
 p_environment text,p_account text,p_charge text) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM billing_private.observations f
  JOIN billing_private.jobs j ON j.id=f.job_id
  JOIN commercial_private.financial_observations o ON o.source_job_id=f.job_id
   AND o.provider_revision=f.observation_sequence
  JOIN commercial_private.coverage c ON c.id=o.coverage_id
  JOIN commercial_private.contract_bindings b ON b.contract_id=c.contract_id AND b.store_id=c.store_id
  WHERE f.job_id=p_job AND f.contract_id=p_contract AND f.payment_id=p_charge
  AND c.store_id=p_store AND c.contract_id=p_contract AND c.charge_id=p_charge
  AND c.environment=p_environment AND c.account_id=p_account
  AND b.environment=p_environment AND b.account_id::text=p_account
  AND j.environment=p_environment AND j.account_id::text=p_account)
$$;
REVOKE ALL ON FUNCTION public.commercial_verify_projected_charge(bigint,uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_verify_projected_charge(bigint,uuid,uuid,text,text,text) TO service_role;

-- Read-only status resolution. Review and pending states are returned, NOT discarded.
CREATE OR REPLACE FUNCTION public.commercial_read_coverage(p_store uuid,p_environment text,p_account text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'storeId',c.store_id,'contractId',c.contract_id,'provider',
  jsonb_build_object('environment',c.environment,'accountId',c.account_id),
  'chargeId',c.charge_id,'startOn',c.start_on,'endExclusive',c.end_exclusive,
  'financialState',coalesce(f.financial_state,'pending'),
  'disposition',coalesce(f.disposition,'review'),
  'evidenceVerified',f.source_job_id IS NOT NULL)), '[]'::jsonb)
 FROM commercial_private.coverage c
 LEFT JOIN commercial_private.current_financial_evidence(p_store,p_environment,p_account) f
  ON f.contract_id=c.contract_id AND f.charge_id=c.charge_id
 WHERE c.store_id=p_store AND c.environment=p_environment AND c.account_id=p_account
$$;
CREATE OR REPLACE FUNCTION public.commercial_read_observations(p_store uuid,p_environment text,p_account text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'observationId',f.source_job_id::text,'chargeId',f.charge_id,'contractId',f.contract_id,
  'storeId',p_store,'provider',jsonb_build_object('environment',p_environment,'accountId',p_account),
  'revision',f.revision,'sourceJobId',f.source_job_id,'observedAt',f.observed_at,
  'financialState',f.financial_state,'disposition',f.disposition,
  'evidenceVerified',true,'grossCents',f.gross_cents,'refundedCents',f.refunded_cents)), '[]'::jsonb)
 FROM commercial_private.current_financial_evidence(p_store,p_environment,p_account) f
$$;
COMMIT;
