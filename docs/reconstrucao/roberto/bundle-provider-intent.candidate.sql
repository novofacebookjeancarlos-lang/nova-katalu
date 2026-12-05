-- Canonical Asaas operation reservation. This is transport intent, not another ledger.
BEGIN;
-- A single subscription owns multiple independent operations; this old unique
-- index was correct only for the retired per-operation contract.
DROP INDEX IF EXISTS commercial_private.commercial_operation_contract_once;
CREATE TABLE billing_private.bundle_provider_attempts(
 operation_id uuid PRIMARY KEY REFERENCES commercial_private.operations(id),
 subscription_id uuid NOT NULL REFERENCES public.subscriptions(id),
 kind text NOT NULL CHECK(kind IN ('initial','proportional')),
 due_on date NOT NULL,
 attempted_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX billing_one_initial_operation ON billing_private.bundle_provider_attempts(subscription_id) WHERE kind='initial';
ALTER TABLE billing_private.bundle_provider_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON billing_private.bundle_provider_attempts FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.billing_bundle_target(p_store uuid,p_actor uuid,p_environment text,p_account uuid,p_operation uuid,p_allocate boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE op commercial_private.operations%ROWTYPE; q commercial_private.quotes%ROWTYPE;
 f commercial_private.financial_quotes%ROWTYPE; s public.subscriptions%ROWTYPE; a billing_private.bundle_provider_attempts%ROWTYPE;
 b commercial_private.operation_payment_bindings%ROWTYPE; kind_value text; due date; amount integer;
BEGIN
 IF p_allocate IS NULL OR NOT commercial_private.owner_verified(p_store,p_actor)
 OR NOT public.commercial_verify_account(p_environment,p_account::text)
 THEN RAISE EXCEPTION 'BILLING_BUNDLE_SCOPE' USING ERRCODE='42501';END IF;
 PERFORM personalized_private.lock_shop(p_store);
 SELECT * INTO STRICT op FROM commercial_private.operations WHERE id=p_operation AND store_id=p_store AND actor_id=p_actor
 AND environment=p_environment AND account_id=p_account::text FOR UPDATE;
 SELECT * INTO STRICT q FROM commercial_private.quotes WHERE id=op.quote_id AND store_id=p_store AND actor_id=p_actor
 AND environment=p_environment AND account_id=p_account::text;
 SELECT * INTO STRICT s FROM public.subscriptions WHERE id=op.contract_id AND store_id=p_store AND kind='plan'
 AND provider_environment=p_environment FOR UPDATE;
 IF op.state='failed' OR s.canceled_at IS NOT NULL OR s.cancel_at_period_end THEN RAISE EXCEPTION 'BILLING_BUNDLE_UNAVAILABLE';END IF;
 IF op.operation_kind='initial' THEN kind_value:='initial';amount:=q.bundle_monthly_cents;due:=op.scheduled_for;
  IF s.monthly_cents<>amount AND op.state<>'confirmed' THEN RAISE EXCEPTION 'BILLING_BUNDLE_AMOUNT';END IF;
 ELSE
  SELECT * INTO STRICT f FROM commercial_private.financial_quotes WHERE quote_id=q.id AND subscription_id=s.id AND store_id=p_store
   AND environment=p_environment AND account_id=p_account::text AND contract_revision=op.quoted_revision;
  kind_value:=CASE WHEN f.mode='pix_proportional' THEN 'proportional' ELSE 'scheduled' END;
  amount:=f.charge_cents;due:=f.activation_on;
  IF s.provider_id IS NULL OR s.customer_ref IS NULL THEN RAISE EXCEPTION 'BILLING_BUNDLE_PROVIDER';END IF;
 END IF;
 SELECT * INTO a FROM billing_private.bundle_provider_attempts WHERE operation_id=op.id;
 IF p_allocate AND a.operation_id IS NULL AND op.state='reserved' AND kind_value<>'scheduled' THEN
  IF op.valid_until<=clock_timestamp() OR due IS NULL OR amount<500 THEN RAISE EXCEPTION 'BILLING_BUNDLE_EXPIRED';END IF;
  IF p_environment='production' AND NOT EXISTS(SELECT 1 FROM billing_private.accounts
     WHERE environment=p_environment AND account_id=p_account AND production_sales_approved)
  THEN RAISE EXCEPTION 'BILLING_BUNDLE_CREATION_DISABLED';END IF;
  IF kind_value='initial' THEN
   IF s.provider_id IS NOT NULL OR s.creating_since IS NOT NULL OR s.paid_until IS NOT NULL
   THEN RAISE EXCEPTION 'BILLING_INITIAL_ALREADY_STARTED';END IF;
   UPDATE public.subscriptions SET first_due_on=due WHERE id=s.id RETURNING * INTO s;
  END IF;
  INSERT INTO billing_private.bundle_provider_attempts(operation_id,subscription_id,kind,due_on)
   VALUES(op.id,s.id,kind_value,due) RETURNING * INTO a;
  UPDATE commercial_private.operations SET state='pending',updated_at=clock_timestamp() WHERE id=op.id RETURNING * INTO op;
 END IF;
 SELECT * INTO b FROM commercial_private.operation_payment_bindings WHERE operation_id=op.id;
 RETURN jsonb_build_object('operationId',op.id,'quoteId',q.id,'subscriptionId',s.id,'storeId',s.store_id,
  'environment',op.environment,'accountId',op.account_id,'state',op.state,'kind',kind_value,
  'amountCents',amount,'monthlyCents',q.bundle_monthly_cents,'dueOn',due,'renewalOn',f.renewal_on,
  'validUntil',op.valid_until,'reference',op.external_reference,'reserved',a.operation_id IS NOT NULL,
  'attemptedAt',a.attempted_at,'paymentId',b.provider_payment_id,'contract',to_jsonb(s));
END $$;
REVOKE ALL ON FUNCTION public.billing_bundle_target(uuid,uuid,text,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_bundle_target(uuid,uuid,text,uuid,uuid,boolean) TO service_role;

CREATE FUNCTION public.billing_claim_bundle_pix(p_store uuid,p_actor uuid,p_environment text,p_account uuid,p_operation uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE x jsonb;
BEGIN
 x:=public.billing_bundle_target(p_store,p_actor,p_environment,p_account,p_operation,false);
 IF x->>'kind'<>'proportional' OR x->>'state'<>'pending' OR (x->>'validUntil')::timestamptz<=clock_timestamp()
 OR (x->>'amountCents')::integer<500 OR x->>'paymentId' IS NOT NULL
 OR (p_environment='production' AND NOT EXISTS(SELECT 1 FROM billing_private.accounts
   WHERE environment=p_environment AND account_id=p_account AND production_sales_approved))
 THEN RETURN false;END IF;
 UPDATE billing_private.bundle_provider_attempts SET attempted_at=clock_timestamp()
 WHERE operation_id=p_operation AND subscription_id=(x->>'subscriptionId')::uuid AND kind='proportional' AND attempted_at IS NULL;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.billing_claim_bundle_pix(uuid,uuid,text,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_claim_bundle_pix(uuid,uuid,text,uuid,uuid) TO service_role;

-- The following function is called inside the ONE fenced financial transaction.
-- Exact operation or subscription+cycle identity, never first pending operation by value.

-- A renewal binds one payment to all accepted, disjoint operations at the
-- same anchor. This table is provenance, not a second entitlement ledger.
CREATE TABLE commercial_private.renewal_binding_operations(
 binding_id uuid NOT NULL REFERENCES commercial_private.operation_payment_bindings(id),
 operation_id uuid NOT NULL UNIQUE REFERENCES commercial_private.operations(id),
 PRIMARY KEY(binding_id,operation_id)
);
ALTER TABLE commercial_private.renewal_binding_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON commercial_private.renewal_binding_operations FROM PUBLIC,anon,authenticated,service_role;

-- The existing subscription owns one irreversible cancellation request.
-- Persist the paid cutoff independently of provider deletion and lease retries.
CREATE TABLE billing_private.plan_cancellations(
 subscription_id uuid PRIMARY KEY REFERENCES public.subscriptions(id),
 operation_id uuid NOT NULL UNIQUE, store_id uuid NOT NULL REFERENCES public.stores(id),
 actor_id uuid NOT NULL, environment text NOT NULL, account_id uuid NOT NULL,
 provider_id text NOT NULL, customer_id text NOT NULL, cutoff date NOT NULL,
 reason text NOT NULL, requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_at timestamptz, verified_job_id bigint REFERENCES billing_private.jobs(id),
 FOREIGN KEY(subscription_id,store_id) REFERENCES public.subscriptions(id,store_id)
);
ALTER TABLE billing_private.plan_cancellations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON billing_private.plan_cancellations FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE commercial_private.operation_payment_bindings ADD COLUMN non_entitling boolean NOT NULL DEFAULT false;
ALTER TABLE commercial_private.operation_payment_bindings ADD CONSTRAINT billing_excluded_renewal_scope
 CHECK(NOT non_entitling OR (kind='renewal' AND operation_id IS NULL AND quote_id IS NULL AND financial_quote_id IS NULL));

CREATE FUNCTION billing_private.scheduled_operations(p_contract uuid,p_environment text,p_account uuid,p_due date)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT o.id FROM commercial_private.operations o JOIN commercial_private.financial_quotes f ON f.quote_id=o.quote_id
 JOIN public.subscriptions s ON s.id=o.contract_id AND s.store_id=o.store_id
 WHERE s.id=p_contract AND s.provider_environment=p_environment AND o.environment=p_environment AND o.account_id=p_account::text
 AND f.subscription_id=s.id AND f.store_id=s.store_id AND f.environment=o.environment AND f.account_id=o.account_id
 AND o.state IN ('reserved','pending','reconciling') AND o.scheduled_for=p_due AND f.mode='next_renewal' AND f.renewal_on=p_due
$$;
REVOKE ALL ON FUNCTION billing_private.scheduled_operations(uuid,text,uuid,date) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION billing_private.renewal_lines(p_contract uuid,p_environment text,p_account uuid,p_due date)
RETURNS TABLE(item_id uuid,operation_id uuid,offer_id uuid,offer_code text,price_version text,quantity integer,unit_cents integer,line_cents bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE ops uuid[]; shop uuid;
BEGIN
 SELECT s.store_id INTO STRICT shop FROM public.subscriptions s WHERE s.id=p_contract AND s.kind='plan' AND s.provider_environment=p_environment;
 SELECT coalesce(array_agg(x),'{}'::uuid[]) INTO ops FROM billing_private.scheduled_operations(p_contract,p_environment,p_account,p_due) x;
 IF cardinality(ops)>0 THEN
  IF EXISTS(SELECT 1 FROM commercial_private.operations o JOIN commercial_private.financial_quotes f ON f.quote_id=o.quote_id
    WHERE o.contract_id=p_contract AND o.state IN ('reserved','pending','reconciling') AND f.mode='pix_proportional')
  THEN RAISE EXCEPTION 'BILLING_SCHEDULED_DEPENDENCY_PENDING';END IF;
  IF EXISTS(SELECT 1 FROM commercial_private.operation_changes d WHERE d.operation_id=ANY(ops) GROUP BY d.offer_code HAVING count(*)>1)
  THEN RAISE EXCEPTION 'BILLING_SCHEDULED_CONFLICT';END IF;
  -- Each delta must still apply to the paid quantity it was accepted against.
  IF EXISTS(SELECT 1 FROM commercial_private.operation_changes d WHERE d.operation_id=ANY(ops)
   AND d.prior_quantity<>(SELECT coalesce(sum(i.quantity),0) FROM commercial_private.subscription_items i
    WHERE i.subscription_id=p_contract AND i.store_id=shop AND i.offer_code=d.offer_code AND commercial_private.item_paid_at(i.id,p_due-1)))
  THEN RAISE EXCEPTION 'BILLING_SCHEDULED_BASE_CHANGED';END IF;
 END IF;
 RETURN QUERY
 SELECT i.id,NULL::uuid,i.offer_id,i.offer_code,i.price_version,i.quantity,i.monthly_unit_cents,i.monthly_line_cents::bigint
 FROM commercial_private.subscription_items i
 WHERE i.subscription_id=p_contract AND i.store_id=shop AND commercial_private.item_paid_at(i.id,p_due-1)
 AND NOT EXISTS(SELECT 1 FROM commercial_private.operation_changes d WHERE d.operation_id=ANY(ops) AND d.offer_code=i.offer_code)
 UNION ALL
 SELECT NULL::uuid,o.id,q.offer_id,q.offer_code,q.price_version,q.quantity,q.monthly_unit_cents,q.monthly_line_cents::bigint
 FROM commercial_private.operations o JOIN commercial_private.operation_changes d ON d.operation_id=o.id
 JOIN commercial_private.quote_items q ON q.quote_id=o.quote_id AND q.offer_code=d.offer_code
 WHERE o.id=ANY(ops) AND d.next_quantity>0 AND q.quantity=d.next_quantity AND q.price_version=d.price_version AND q.monthly_unit_cents=d.unit_cents;
END $$;
REVOKE ALL ON FUNCTION billing_private.renewal_lines(uuid,text,uuid,date) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION billing_private.bind_bundle_payment(p_environment text,p_account uuid,p_contract uuid,p_snapshot jsonb)
RETURNS commercial_private.operation_payment_bindings LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE b commercial_private.operation_payment_bindings%ROWTYPE; s public.subscriptions%ROWTYPE;
 op commercial_private.operations%ROWTYPE; q commercial_private.quotes%ROWTYPE; fq commercial_private.financial_quotes%ROWTYPE;
 a billing_private.bundle_provider_attempts%ROWTYPE; due date:=(p_snapshot->>'dueDate')::date;
 amount integer:=(p_snapshot->>'amountCents')::integer; payment text:=p_snapshot->>'paymentId';
 ref text:=p_snapshot->>'externalReference'; provider_sub text:=p_snapshot->>'subscription';
 kind_value text; end_on date; expected bigint; count_ops integer; anchor integer;
BEGIN
 SELECT * INTO STRICT s FROM public.subscriptions WHERE id=p_contract AND kind='plan' AND provider_environment=p_environment FOR UPDATE;
 IF s.customer_ref IS DISTINCT FROM p_snapshot->>'customer' OR s.provider_id IS NULL THEN RAISE EXCEPTION 'BILLING_IDENTITY_MISMATCH';END IF;
 SELECT * INTO b FROM commercial_private.operation_payment_bindings WHERE provider_payment_id=payment;
 IF FOUND THEN
  IF b.subscription_id<>s.id OR b.store_id<>s.store_id OR b.environment<>p_environment OR b.account_id<>p_account::text
   OR b.charge_cents<>amount OR b.coverage_from<>due
   OR (b.kind='proportional' AND (provider_sub IS NOT NULL OR ref IS DISTINCT FROM 'katalu-commercial-'||b.operation_id::text))
   OR (b.kind<>'proportional' AND provider_sub IS DISTINCT FROM s.provider_id)
  THEN RAISE EXCEPTION 'BILLING_IDENTITY_MISMATCH';END IF;
  IF b.kind='renewal' AND NOT b.non_entitling AND EXISTS(SELECT 1 FROM billing_private.plan_cancellations pc WHERE pc.subscription_id=s.id AND pc.cutoff<=due) THEN
   IF b.operation_id IS NOT NULL OR EXISTS(SELECT 1 FROM commercial_private.coverage c WHERE c.charge_id=payment) THEN RAISE EXCEPTION 'BILLING_CANCELLATION_BOUND_COVERAGE';END IF;
   UPDATE commercial_private.operation_payment_bindings SET non_entitling=true WHERE id=b.id RETURNING * INTO b;
  END IF;
  RETURN b;
 END IF;
 IF provider_sub IS NULL THEN
  IF ref IS NULL OR ref !~ '^katalu-commercial-[0-9a-f-]{36}$' THEN RAISE EXCEPTION 'BILLING_UNLINKED_PAYMENT';END IF;
  SELECT * INTO STRICT a FROM billing_private.bundle_provider_attempts WHERE operation_id=substring(ref from 19)::uuid
   AND subscription_id=s.id AND kind='proportional' AND attempted_at IS NOT NULL;
  SELECT * INTO STRICT op FROM commercial_private.operations WHERE id=a.operation_id AND store_id=s.store_id
   AND contract_id=s.id AND environment=p_environment AND account_id=p_account::text AND state IN ('reserved','pending','reconciling','failed','confirmed');
  SELECT * INTO STRICT q FROM commercial_private.quotes WHERE id=op.quote_id;
  SELECT * INTO STRICT fq FROM commercial_private.financial_quotes WHERE quote_id=q.id AND subscription_id=s.id AND store_id=s.store_id
   AND mode='pix_proportional' AND environment=p_environment AND account_id=p_account::text;
  IF fq.charge_cents<>amount OR fq.activation_on<>due OR a.due_on<>due OR ref<>op.external_reference
  THEN RAISE EXCEPTION 'BILLING_INVALID_AMOUNT';END IF;
  kind_value:='proportional';end_on:=fq.renewal_on;
 ELSE
  IF provider_sub<>s.provider_id OR s.first_due_on IS NULL OR due<s.first_due_on THEN RAISE EXCEPTION 'BILLING_IDENTITY_MISMATCH';END IF;
  anchor:=extract(day from s.first_due_on)::integer;
  IF extract(day from due)::integer<>least(anchor,extract(day from (date_trunc('month',due)+interval '1 month - 1 day'))::integer)
  THEN RAISE EXCEPTION 'BILLING_IDENTITY_MISMATCH';END IF;
  end_on:=(date_trunc('month',due)+interval '1 month')::date
    +least(anchor,extract(day from (date_trunc('month',due)+interval '2 months - 1 day'))::integer)-1;
  -- A charge after cancellation is actual monetary evidence for Control/refund,
  -- not a renewal. Its amount is observed, never quoted or used to grant rights.
  IF EXISTS(SELECT 1 FROM billing_private.plan_cancellations pc WHERE pc.subscription_id=s.id AND pc.store_id=s.store_id
      AND pc.environment=p_environment AND pc.account_id=p_account AND pc.provider_id=provider_sub AND pc.customer_id=s.customer_ref AND pc.cutoff<=due) THEN
   INSERT INTO commercial_private.operation_payment_bindings(subscription_id,store_id,environment,account_id,provider_payment_id,
    charge_cents,coverage_from,coverage_until_exclusive,kind,non_entitling)
   VALUES(s.id,s.store_id,p_environment,p_account::text,payment,amount,due,end_on,'renewal',true) RETURNING * INTO b;
   RETURN b;
  END IF;
  IF EXISTS(SELECT 1 FROM commercial_private.operation_payment_bindings
     WHERE subscription_id=s.id AND kind IN ('initial','renewal') AND coverage_from=due)
  THEN RAISE EXCEPTION 'BILLING_IDENTITY_MISMATCH';END IF;
  IF due=s.first_due_on THEN
   SELECT * INTO STRICT a FROM billing_private.bundle_provider_attempts WHERE subscription_id=s.id AND kind='initial' AND due_on=due;
   SELECT * INTO STRICT op FROM commercial_private.operations WHERE id=a.operation_id AND contract_id=s.id
     AND store_id=s.store_id AND environment=p_environment AND account_id=p_account::text AND operation_kind='initial';
   SELECT * INTO STRICT q FROM commercial_private.quotes WHERE id=op.quote_id;
   expected:=q.bundle_monthly_cents;kind_value:='initial';
  ELSE
   kind_value:='renewal';
   SELECT coalesce(sum(l.line_cents),0) INTO expected FROM billing_private.renewal_lines(s.id,p_environment,p_account,due) l;

  END IF;
  IF expected<>amount OR expected<500 THEN RAISE EXCEPTION 'BILLING_INVALID_AMOUNT';END IF;
 END IF;
 INSERT INTO commercial_private.operation_payment_bindings(operation_id,quote_id,subscription_id,store_id,environment,account_id,
   provider_payment_id,charge_cents,coverage_from,coverage_until_exclusive,kind,financial_quote_id)
 VALUES(op.id,q.id,s.id,s.store_id,p_environment,p_account::text,payment,amount,due,end_on,kind_value,fq.id) RETURNING * INTO b;
 IF kind_value='renewal' THEN
  INSERT INTO commercial_private.renewal_binding_operations(binding_id,operation_id)
   SELECT b.id,x FROM billing_private.scheduled_operations(s.id,p_environment,p_account,due) x;
  INSERT INTO commercial_private.payment_binding_lines(binding_id,subscription_item_id,allocated_cents)
   SELECT b.id,l.item_id,l.line_cents::integer FROM billing_private.renewal_lines(s.id,p_environment,p_account,due) l WHERE l.item_id IS NOT NULL;
  IF (SELECT coalesce(sum(l.line_cents),0) FROM billing_private.renewal_lines(s.id,p_environment,p_account,due) l)<>amount
   THEN RAISE EXCEPTION 'BILLING_ALLOCATION_SUM';END IF;
 END IF;
 RETURN b;
END $$;
REVOKE ALL ON FUNCTION billing_private.bind_bundle_payment(text,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
