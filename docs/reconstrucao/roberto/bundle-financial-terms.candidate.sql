-- Roberto / Adão canonical commercial schema dependency: financial_quotes,
-- financial_quote_lines, quote_items, subscription_items, operation_payment_bindings.
-- Candidate only. This function prices a canonical commercial quote, not an independent offer.
BEGIN;
CREATE FUNCTION billing_private.quote_terms(
 p_quote uuid,p_subscription uuid,p_kind text,p_cycle_start date,p_cycle_end date,p_expires timestamptz,p_items jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE q commercial_private.quotes%ROWTYPE; s public.subscriptions%ROWTYPE;
 f commercial_private.financial_quotes%ROWTYPE; today date:=(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date;
 deadline timestamptz; day_count integer; remaining integer; prior bigint; next_total bigint;
 delta bigint; proportional integer; charge integer; chosen_mode text; activation date; lines jsonb;
 expected_items jsonb; allocation jsonb; digest_value text; paid_cycle boolean; trial_cycle boolean;
 additive boolean;
BEGIN
 SELECT * INTO STRICT q FROM commercial_private.quotes WHERE id=p_quote FOR SHARE;
 PERFORM personalized_private.lock_shop(q.store_id);
 SELECT * INTO STRICT s FROM public.subscriptions WHERE id=p_subscription AND store_id=q.store_id
  AND kind='plan' AND provider_environment=q.environment FOR UPDATE;
 IF NOT commercial_private.owner_verified(q.store_id,q.actor_id)
  OR NOT public.commercial_verify_account(q.environment,q.account_id)
  OR q.quoted_revision<>s.commercial_revision OR q.change_kind IS DISTINCT FROM p_kind
  OR p_kind NOT IN ('additional','increase','upgrade','reduction','cancel_addon','renewal')
  OR q.cycle_start IS DISTINCT FROM p_cycle_start OR q.cycle_end_exclusive IS DISTINCT FROM p_cycle_end
  OR p_cycle_start IS NULL OR p_cycle_end IS NULL OR p_expires IS NULL
  OR p_cycle_start>today OR today>=p_cycle_end OR p_cycle_end-p_cycle_start NOT BETWEEN 1 AND 31
 THEN RAISE EXCEPTION 'BILLING_FINANCE_QUOTE_SCOPE';END IF;
 -- Retry returns the exact immutable financial term (never recompute at a different date).
 SELECT * INTO f FROM commercial_private.financial_quotes WHERE quote_id=q.id;
 IF FOUND THEN
  IF f.subscription_id<>s.id OR f.contract_revision<>q.quoted_revision
   OR f.cycle_start<>p_cycle_start OR f.cycle_end_exclusive<>p_cycle_end
   OR f.valid_until<=clock_timestamp() THEN RAISE EXCEPTION 'BILLING_FINANCE_QUOTE_EXPIRED';END IF;
 ELSE
  SELECT EXISTS(SELECT 1 FROM commercial_private.coverage c
   JOIN commercial_private.operation_payment_bindings b ON b.provider_payment_id=c.charge_id
     AND b.subscription_id=s.id AND b.kind IN ('initial','renewal')
   JOIN LATERAL (SELECT x.disposition FROM commercial_private.financial_observations x
    WHERE x.coverage_id=c.id ORDER BY x.provider_revision DESC LIMIT 1) last ON last.disposition='retain'
   JOIN public.billing_charges ch ON ch.provider_payment_id=c.charge_id AND ch.status='paid'
   WHERE c.contract_id=s.id AND c.store_id=q.store_id AND c.environment=q.environment
    AND c.account_id=q.account_id AND c.start_on=p_cycle_start AND c.end_exclusive=p_cycle_end)
  INTO paid_cycle;
  SELECT EXISTS(SELECT 1 FROM commercial_private.grants g WHERE g.subscription_id=s.id
    AND g.store_id=q.store_id AND g.revoked_at IS NULL AND g.valid_from<=today
    AND g.valid_until_exclusive=p_cycle_end AND today<g.valid_until_exclusive)
  INTO trial_cycle;
  IF NOT paid_cycle AND NOT trial_cycle THEN RAISE EXCEPTION 'BILLING_NO_VERIFIED_CYCLE';END IF;
  -- Sum the frozen active quantities and unit prices. Never use the current Control price to
  -- derive money already paid. Only identical-price positive deltas are eligible for immediate Pix.
  WITH old AS (
    SELECT i.offer_code, min(i.offer_id::text)::uuid offer_id,min(i.price_version) version,
      min(i.monthly_unit_cents) unit_cents,sum(i.quantity)::integer quantity,
      sum(i.monthly_line_cents)::bigint total,count(distinct i.offer_id) versions
    FROM commercial_private.subscription_items i
    WHERE i.subscription_id=s.id AND i.store_id=q.store_id
     AND i.starts_on<=today AND (i.ends_on IS NULL OR i.ends_on>today)
    GROUP BY i.offer_code
  ), desired AS (
    SELECT x.offer_code,x.offer_id,x.price_version version,x.monthly_unit_cents unit_cents,x.quantity,
     x.monthly_line_cents::bigint total,x.kind FROM commercial_private.quote_items x WHERE x.quote_id=q.id
  ), diff AS (
    SELECT coalesce(n.offer_code,o.offer_code) code,n.offer_id,n.version,n.unit_cents,n.kind,
     coalesce(n.quantity,0)-coalesce(o.quantity,0) quantity,
     coalesce(n.total,0)-coalesce(o.total,0) delta,
     coalesce(o.total,0) prior_total,coalesce(n.total,0) next_total,
     (n.offer_code IS NULL OR coalesce(o.quantity,0)>n.quantity OR
       (o.offer_code IS NOT NULL AND (o.versions<>1 OR o.offer_id IS DISTINCT FROM n.offer_id OR o.unit_cents IS DISTINCT FROM n.unit_cents))
       OR (n.kind='base' AND (o.offer_code IS NULL OR o.quantity<>n.quantity))) incompatible
    FROM old o FULL JOIN desired n USING(offer_code)
  )
  SELECT coalesce(sum(prior_total),0),coalesce(sum(next_total),0),coalesce(sum(greatest(delta,0)),0),
    NOT coalesce(bool_or(incompatible),true),
    coalesce(jsonb_agg(jsonb_build_object('offerId',offer_id,'code',code,'version',version,
      'quantity',quantity,'unitCents',unit_cents,'lineCents',delta) ORDER BY code)
      FILTER(WHERE quantity>0 AND delta>0 AND NOT incompatible),'[]'::jsonb)
  INTO prior,next_total,delta,additive,expected_items FROM diff;
  IF next_total<>q.bundle_monthly_cents OR next_total<500 OR next_total>2147483647
    OR (paid_cycle AND prior<>q.previous_monthly_cents)
    OR delta>2147483647 THEN RAISE EXCEPTION 'BILLING_FINANCE_QUOTE_TOTAL';END IF;
  IF paid_cycle AND additive AND delta>0 AND p_kind IN ('additional','increase') THEN
    IF jsonb_typeof(p_items)<>'array' OR
      (SELECT coalesce(jsonb_agg(x ORDER BY x->>'code'),'[]'::jsonb) FROM jsonb_array_elements(p_items) x)
      IS DISTINCT FROM expected_items THEN RAISE EXCEPTION 'BILLING_FINANCE_QUOTE_DELTA';END IF;
  END IF;
  day_count:=p_cycle_end-p_cycle_start;remaining:=p_cycle_end-today;
  proportional:=CASE WHEN paid_cycle AND additive AND p_kind IN ('additional','increase')
     THEN ((2*delta*remaining+day_count)/(2*day_count))::integer ELSE 0 END;
  chosen_mode:=CASE WHEN paid_cycle AND additive AND proportional>=500 AND q.activation_preference='immediate'
     THEN 'pix_proportional' WHEN p_kind='renewal' THEN 'renewal' ELSE 'next_renewal' END;
  charge:=CASE WHEN chosen_mode='pix_proportional' THEN proportional ELSE 0 END;
  activation:=CASE WHEN charge>0 THEN today ELSE p_cycle_end END;
  deadline:=least(p_expires,((q.expires_on+1)::timestamp AT TIME ZONE 'America/Sao_Paulo'),
     CASE WHEN charge>0 THEN ((today+1)::timestamp AT TIME ZONE 'America/Sao_Paulo')
          ELSE (p_cycle_end::timestamp AT TIME ZONE 'America/Sao_Paulo') END);
  IF deadline<=clock_timestamp() THEN RAISE EXCEPTION 'BILLING_FINANCE_QUOTE_EXPIRED';END IF;
  -- Largest-remainder allocation: every cent belongs to exactly one item,
  -- with deterministic offer-code tie break. The minimum applies to the basket, not each line.
  WITH parts AS (
    SELECT x->>'code' code,((x->>'lineCents')::bigint*remaining/day_count)::integer floor_cents,
     ((x->>'lineCents')::bigint*remaining%day_count) remainder
    FROM jsonb_array_elements(expected_items) x
  ), ranked AS (
    SELECT *,row_number() OVER(ORDER BY remainder DESC,code) rn,sum(floor_cents) OVER() floor_sum FROM parts
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('code',code,'allocatedCents',
    CASE WHEN charge=0 THEN 0 ELSE floor_cents+CASE WHEN rn<=charge-floor_sum THEN 1 ELSE 0 END END)
    ORDER BY code),'[]'::jsonb) INTO allocation FROM ranked;
  IF (SELECT coalesce(sum((x->>'allocatedCents')::integer),0) FROM jsonb_array_elements(allocation) x)<>charge
   THEN RAISE EXCEPTION 'BILLING_ALLOCATION_SUM';END IF;
  digest_value:=encode(extensions.digest(convert_to(jsonb_build_array(q.id,s.id,q.store_id,q.environment,
   q.account_id,q.quoted_revision,q.bundle_hash,q.previous_monthly_cents,next_total,chosen_mode,
   p_cycle_start,p_cycle_end,activation,deadline,proportional,charge,allocation)::text,'UTF8'),'sha256'),'hex');
  INSERT INTO commercial_private.financial_quotes(quote_id,subscription_id,store_id,environment,account_id,
    contract_revision,previous_cents,next_cents,proportional_cents,charge_cents,mode,cycle_start,cycle_end_exclusive,
    activation_on,renewal_on,valid_until,minimum_cents,terms_hash)
  VALUES(q.id,s.id,q.store_id,q.environment,q.account_id,q.quoted_revision,q.previous_monthly_cents,
   next_total,proportional,charge,chosen_mode,p_cycle_start,p_cycle_end,activation,p_cycle_end,deadline,500,digest_value)
  RETURNING * INTO f;
  INSERT INTO commercial_private.financial_quote_lines(financial_quote_id,offer_code,allocated_cents)
   SELECT f.id,x->>'code',(x->>'allocatedCents')::integer FROM jsonb_array_elements(allocation) x;
 END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('code',l.offer_code,'allocatedCents',l.allocated_cents)
   ORDER BY l.offer_code),'[]'::jsonb) INTO lines
 FROM commercial_private.financial_quote_lines l WHERE l.financial_quote_id=f.id;
 IF (SELECT coalesce(sum((x->>'allocatedCents')::integer),0) FROM jsonb_array_elements(lines) x)<>f.charge_cents
 THEN RAISE EXCEPTION 'BILLING_ALLOCATION_SUM';END IF;
 RETURN jsonb_build_object('financeQuoteId',f.id,'quoteId',q.id,'operationKind',f.mode,
  'proportionalCents',f.proportional_cents,'chargeCents',f.charge_cents,'validUntil',f.valid_until,
  'activationOn',f.activation_on,'renewalOn',f.renewal_on,'cycleStart',f.cycle_start,
  'cycleEndExclusive',f.cycle_end_exclusive,'minimumCents',f.minimum_cents,'termsHash',f.terms_hash,
  'alternative',CASE WHEN f.mode='next_renewal' THEN 'next_renewal' ELSE NULL END,'lines',lines);
END $$;
REVOKE ALL ON FUNCTION billing_private.quote_terms(uuid,uuid,text,date,date,timestamptz,jsonb)
 FROM PUBLIC,anon,authenticated,service_role;
-- The only caller is the commercial SECURITY DEFINER quote transaction.
-- Server adapter; derive all inputs from the existing canonical quote, never the browser.
CREATE FUNCTION public.billing_price_bundle(p_store uuid,p_actor uuid,p_environment text,p_account uuid,p_quote uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE q commercial_private.quotes%ROWTYPE; s public.subscriptions%ROWTYPE; items jsonb;
BEGIN
 IF NOT commercial_private.owner_verified(p_store,p_actor)
 OR NOT public.commercial_verify_account(p_environment,p_account::text) THEN RAISE EXCEPTION 'BILLING_QUOTE_SCOPE' USING ERRCODE='42501';END IF;
 PERFORM personalized_private.lock_shop(p_store);
 SELECT * INTO STRICT q FROM commercial_private.quotes WHERE id=p_quote AND store_id=p_store AND actor_id=p_actor
 AND environment=p_environment AND account_id=p_account::text FOR SHARE;
 IF q.change_kind='initial' THEN RETURN jsonb_build_object('quoteId',q.id,'operationKind','initial','chargeCents',q.bundle_monthly_cents);END IF;
 SELECT * INTO STRICT s FROM public.subscriptions WHERE store_id=p_store AND kind='plan' AND provider_environment=p_environment FOR UPDATE;
 WITH old AS (SELECT offer_code,sum(quantity)::integer quantity FROM commercial_private.subscription_items
   WHERE subscription_id=s.id AND starts_on<=(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date
    AND (ends_on IS NULL OR ends_on>(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date) GROUP BY offer_code)
 SELECT coalesce(jsonb_agg(jsonb_build_object('offerId',qi.offer_id,'code',qi.offer_code,'version',qi.price_version,
 'quantity',qi.quantity-coalesce(o.quantity,0),'unitCents',qi.monthly_unit_cents,
 'lineCents',(qi.quantity-coalesce(o.quantity,0))::bigint*qi.monthly_unit_cents) ORDER BY qi.offer_code)
 FILTER (WHERE qi.quantity>coalesce(o.quantity,0)),'[]'::jsonb) INTO items
 FROM commercial_private.quote_items qi LEFT JOIN old o USING(offer_code) WHERE qi.quote_id=q.id;
 RETURN billing_private.quote_terms(q.id,s.id,q.change_kind,q.cycle_start,q.cycle_end_exclusive,
  ((q.expires_on+1)::timestamp AT TIME ZONE 'America/Sao_Paulo'),items);
END $$;
REVOKE ALL ON FUNCTION public.billing_price_bundle(uuid,uuid,text,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_price_bundle(uuid,uuid,text,uuid,uuid) TO service_role;
COMMIT;
