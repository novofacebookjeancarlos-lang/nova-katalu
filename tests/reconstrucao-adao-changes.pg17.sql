-- PROPOSAL / synthetic commercial finance term: Roberto has NOT yet integrated
-- the proportional Asaas writer. These tests prove Adão's acceptance, rebase,
-- idempotency, two equal amount intents and fail-closed unpaid rights.
-- Never fabricate billing_private.observations or financial charges here.
DO $changes$
DECLARE shop uuid; sub_id uuid; admin uuid:='10000000-0000-4000-8000-000000000003';
 actor uuid:='10000000-0000-4000-8000-000000000004';
 env text; account text:='90000000-0000-4000-8000-000000000004';
 base uuid; photos uuid; domain_offer uuid; bling_offer uuid;
 q jsonb; accepted jsonb; q_id uuid; fq_id uuid; hash text; state jsonb;
 first_op uuid:='b0000000-0000-4000-8000-000000000071';
 second_op uuid:='b0000000-0000-4000-8000-000000000072';
 third_op uuid:='b0000000-0000-4000-8000-000000000073';
 fourth_op uuid:='b0000000-0000-4000-8000-000000000074';
 today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
 renewal date:=(today+interval '1 month')::date;
BEGIN
 SELECT id INTO shop FROM public.stores WHERE slug='nova-rebuild';
 SELECT id INTO sub_id FROM public.subscriptions WHERE store_id=shop AND kind='plan';
 SELECT environment INTO env FROM public.platform_billing_environment WHERE singleton;
 SELECT id INTO base FROM commercial_private.offers WHERE service_code='plan.catalog.base';
 SELECT id INTO photos FROM commercial_private.offers WHERE service_code='expansion.photos.plus5';
 UPDATE commercial_private.offer_definitions SET status='available'
 WHERE code IN ('addon.custom_domain','addon.bling');
 domain_offer:=public.commercial_control_publish_price(admin,'addon.custom_domain',
  'synthetic-test-price',600,true,true);
 bling_offer:=public.commercial_control_publish_price(admin,'addon.bling',
  'synthetic-test-price',600,true,true);
 -- A paid product expansion may be canceled without deleting any products.
 q:=public.commercial_quote_bundle(shop,actor,env,account,jsonb_build_array(
  jsonb_build_object('offerId',base,'quantity',1),
  jsonb_build_object('offerId',photos,'quantity',1)),'next_renewal');
 IF q->>'changeKind'<>'reduction' OR (q->>'monthlyTotalCents')::integer<>1689
 THEN RAISE EXCEPTION 'REDUCTION_QUOTE_INVALID %',q;END IF;
 q_id:=(q->>'quoteId')::uuid;
 INSERT INTO commercial_private.financial_quotes(
  quote_id,subscription_id,store_id,environment,account_id,contract_revision,
  previous_cents,next_cents,proportional_cents,charge_cents,mode,
  cycle_start,cycle_end_exclusive,activation_on,renewal_on,
  valid_until,minimum_cents,terms_hash)
 VALUES(q_id,sub_id,shop,env,account,(q->>'contractRevision')::bigint,
  1988,1689,0,0,'next_renewal',today,renewal,renewal,renewal,
  clock_timestamp()+interval '1 hour',500,repeat('a',64)) RETURNING id INTO fq_id;
 hash:=commercial_private.accepted_quote_hash(q_id);
 accepted:=public.commercial_accept_bundle(shop,actor,env,account,q_id,first_op,hash);
 IF (accepted->>'scheduledFor')::date<>renewal
 THEN RAISE EXCEPTION 'REDUCTION_NOT_SCHEDULED';END IF;
 state:=commercial_private.rights(shop);
 IF (state->'limits'->>'products')::integer<>200
 THEN RAISE EXCEPTION 'REDUCTION_DELETED_PAID_CAPACITY';END IF;
 IF NOT EXISTS(SELECT 1 FROM commercial_private.operation_changes d
  WHERE d.operation_id=first_op AND d.offer_code='expansion.products.plus100'
   AND d.change_kind='remove')
 THEN RAISE EXCEPTION 'REDUCTION_DIFFERENCE_MISSING';END IF;

 -- First independent addon, priced ONLY in this synthetic Control fixture.
 q:=public.commercial_quote_bundle(shop,actor,env,account,jsonb_build_array(
  jsonb_build_object('offerId',base,'quantity',1),
  jsonb_build_object('offerId',photos,'quantity',1),
  jsonb_build_object('offerId',domain_offer,'quantity',1)),'immediate');
 IF (q->>'previousMonthlyCents')::integer<>1689
  OR (q->>'monthlyTotalCents')::integer<>2289
 THEN RAISE EXCEPTION 'PENDING_REBASE_WRONG %',q;END IF;
 q_id:=(q->>'quoteId')::uuid;
 INSERT INTO commercial_private.financial_quotes(
  quote_id,subscription_id,store_id,environment,account_id,contract_revision,
  previous_cents,next_cents,proportional_cents,charge_cents,mode,
  cycle_start,cycle_end_exclusive,activation_on,renewal_on,
  valid_until,minimum_cents,terms_hash)
 VALUES(q_id,sub_id,shop,env,account,(q->>'contractRevision')::bigint,
  1689,2289,600,600,'pix_proportional',today,renewal,today,renewal,
  clock_timestamp()+interval '1 hour',500,repeat('b',64)) RETURNING id INTO fq_id;
 INSERT INTO commercial_private.financial_quote_lines(
  financial_quote_id,offer_code,allocated_cents)
 VALUES(fq_id,'addon.custom_domain',600);
 hash:=commercial_private.accepted_quote_hash(q_id);
 BEGIN
  PERFORM public.commercial_accept_bundle(shop,actor,env,account,q_id,second_op,repeat('0',64));
  RAISE EXCEPTION 'ALTERED_FINANCIAL_HASH_ACCEPTED';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM<>'COMMERCIAL_QUOTE_TAMPERED' THEN RAISE;END IF;
 END;
 accepted:=public.commercial_accept_bundle(shop,actor,env,account,q_id,second_op,hash);
 IF (accepted->>'chargeCents')::integer<>600
  OR (accepted->>'reused')::boolean IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'PRORATA_ACCEPT_FAILED';END IF;
 IF (public.commercial_accept_bundle(shop,actor,env,account,q_id,second_op,hash)
  ->>'reused')::boolean IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'PRORATA_REPLAY_NOT_IDEMPOTENT';END IF;

 -- Second distinct addon has the SAME 600-cent charge, but a different
 -- operation, quote, finance term and provider charge ID.
 q:=public.commercial_quote_bundle(shop,actor,env,account,jsonb_build_array(
  jsonb_build_object('offerId',base,'quantity',1),
  jsonb_build_object('offerId',photos,'quantity',1),
  jsonb_build_object('offerId',domain_offer,'quantity',1),
  jsonb_build_object('offerId',bling_offer,'quantity',1)),'immediate');
 IF (q->>'previousMonthlyCents')::integer<>2289
  OR (q->>'monthlyTotalCents')::integer<>2889
 THEN RAISE EXCEPTION 'SECOND_EQUAL_AMOUNT_QUOTE_WRONG %',q;END IF;
 q_id:=(q->>'quoteId')::uuid;
 INSERT INTO commercial_private.financial_quotes(
  quote_id,subscription_id,store_id,environment,account_id,contract_revision,
  previous_cents,next_cents,proportional_cents,charge_cents,mode,
  cycle_start,cycle_end_exclusive,activation_on,renewal_on,
  valid_until,minimum_cents,terms_hash)
 VALUES(q_id,sub_id,shop,env,account,(q->>'contractRevision')::bigint,
  2289,2889,600,600,'pix_proportional',today,renewal,today,renewal,
  clock_timestamp()+interval '1 hour',500,repeat('c',64)) RETURNING id INTO fq_id;
 INSERT INTO commercial_private.financial_quote_lines(
  financial_quote_id,offer_code,allocated_cents)
 VALUES(fq_id,'addon.bling',600);
 hash:=commercial_private.accepted_quote_hash(q_id);
 PERFORM public.commercial_accept_bundle(shop,actor,env,account,q_id,third_op,hash);
 IF (SELECT count(*) FROM commercial_private.operations o
  WHERE o.contract_id=sub_id AND o.state='reserved')<>3
 THEN RAISE EXCEPTION 'DISJOINT_PENDING_OPERATIONS_BLOCKED';END IF;
 IF (SELECT count(*) FROM public.subscriptions WHERE store_id=shop)<>1
 THEN RAISE EXCEPTION 'SECOND_SUBSCRIPTION_CREATED';END IF;
 -- M09's single-operation-per-contract index must be replaced, never simply
 -- discarded with no identity protections. Three accepted changes share ONE
 -- subscription and have independent quote/operation/idempotency keys.
 IF to_regclass('commercial_private.commercial_operation_contract_once') IS NOT NULL
  OR to_regclass('commercial_private.commercial_initial_operation_once') IS NULL
 THEN RAISE EXCEPTION 'COMMERCIAL_OPERATION_INDEX_CUTOVER_INVALID';END IF;
 IF (SELECT count(DISTINCT id) FROM commercial_private.operations o
      WHERE o.contract_id=sub_id AND o.state='reserved' AND o.operation_kind<>'initial')<>3
  OR (SELECT count(DISTINCT quote_id) FROM commercial_private.operations o
      WHERE o.contract_id=sub_id AND o.state='reserved' AND o.operation_kind<>'initial')<>3
  OR (SELECT count(DISTINCT idempotency_key) FROM commercial_private.operations o
      WHERE o.contract_id=sub_id AND o.state='reserved' AND o.operation_kind<>'initial')<>3
 THEN RAISE EXCEPTION 'COMMERCIAL_OPERATION_IDENTITIES_NOT_DISTINCT';END IF;
 IF (SELECT count(*) FROM commercial_private.operations
     WHERE contract_id=sub_id AND operation_kind='initial')<>1
 THEN RAISE EXCEPTION 'COMMERCIAL_INITIAL_OPERATION_NOT_UNIQUE';END IF;
 -- Fourth independent, small increase scheduled at renewal; no rights now.
 q:=public.commercial_quote_bundle(shop,actor,env,account,jsonb_build_array(
  jsonb_build_object('offerId',base,'quantity',1),
  jsonb_build_object('offerId',photos,'quantity',2),
  jsonb_build_object('offerId',domain_offer,'quantity',1),
  jsonb_build_object('offerId',bling_offer,'quantity',1)),'next_renewal');
 IF q->>'changeKind'<>'increase' OR (q->>'previousMonthlyCents')::integer<>2889
  OR (q->>'monthlyDeltaCents')::integer<>199
 THEN RAISE EXCEPTION 'SCHEDULED_ADDITION_QUOTE_WRONG %',q;END IF;
 q_id:=(q->>'quoteId')::uuid;
 INSERT INTO commercial_private.financial_quotes(
  quote_id,subscription_id,store_id,environment,account_id,contract_revision,
  previous_cents,next_cents,proportional_cents,charge_cents,mode,
  cycle_start,cycle_end_exclusive,activation_on,renewal_on,
  valid_until,minimum_cents,terms_hash)
 VALUES(q_id,sub_id,shop,env,account,(q->>'contractRevision')::bigint,
  (q->>'previousMonthlyCents')::integer,(q->>'monthlyTotalCents')::integer,
  0,0,'next_renewal',today,renewal,renewal,renewal,
  clock_timestamp()+interval '1 hour',500,repeat('d',64));
 hash:=commercial_private.accepted_quote_hash(q_id);
 accepted:=public.commercial_accept_bundle(shop,actor,env,account,q_id,fourth_op,hash);
 IF (accepted->>'scheduledFor')::date<>renewal
  OR (SELECT o.valid_until IS NOT NULL FROM commercial_private.operations o WHERE o.id=fourth_op)
  OR (SELECT count(*) FROM commercial_private.operations o
      WHERE o.contract_id=sub_id AND o.state='reserved')<>4
 THEN RAISE EXCEPTION 'SCHEDULED_ADDITION_EXPIRED_OR_DROPPED';END IF;
 state:=commercial_private.rights(shop);
 IF (state->>'allowed')::boolean IS DISTINCT FROM true
  OR jsonb_array_length(state->'services')<>0
  OR (state->'limits'->>'products')::integer<>200
  OR (state->'limits'->>'photos_per_product')::integer<>10
 THEN RAISE EXCEPTION 'UNPAID_ADDON_PREMATURELY_ACTIVE %',state;END IF;
 -- Fixture-only binding. No observation is registered; a provider ID is NOT
 -- a grant of paid rights, and the binding references exactly operation #2.
 INSERT INTO commercial_private.operation_payment_bindings(
  operation_id,quote_id,subscription_id,store_id,environment,account_id,
  provider_payment_id,charge_cents,coverage_from,coverage_until_exclusive,
  kind,financial_quote_id)
 SELECT op.id,op.quote_id,sub_id,shop,env,account,
  'pay_prorata_identity_fixture',600,today,renewal,'proportional',fq.id
 FROM commercial_private.operations op
 JOIN commercial_private.financial_quotes fq ON fq.quote_id=op.quote_id
 WHERE op.id=second_op;
 IF (commercial_private.rights(shop)->'services') ? 'custom_domain'
 THEN RAISE EXCEPTION 'UNPAID_PROVIDER_ID_GRANTED_SERVICE';END IF;
END $changes$;
