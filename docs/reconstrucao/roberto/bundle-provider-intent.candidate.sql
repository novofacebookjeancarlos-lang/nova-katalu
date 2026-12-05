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
  IF b.kind='proportional' AND p_snapshot->>'status' IN ('RECEIVED','CONFIRMED') AND
    ((p_snapshot->>'paidOn') IS NULL OR (p_snapshot->>'paidOn')::date>b.coverage_from)
  THEN RAISE EXCEPTION 'BILLING_LATE_PROPORTIONAL_PAYMENT';END IF;
  RETURN b;
 END IF;
 IF provider_sub IS NULL THEN
  IF ref IS NULL OR ref !~ '^katalu-commercial-[0-9a-f-]{36}$' THEN RAISE EXCEPTION 'BILLING_UNLINKED_PAYMENT';END IF;
  SELECT * INTO STRICT a FROM billing_private.bundle_provider_attempts WHERE operation_id=substring(ref from 19)::uuid
   AND subscription_id=s.id AND kind='proportional' AND attempted_at IS NOT NULL;
  SELECT * INTO STRICT op FROM commercial_private.operations WHERE id=a.operation_id AND store_id=s.store_id
   AND contract_id=s.id AND environment=p_environment AND account_id=p_account::text AND state IN ('reserved','pending','reconciling');
  SELECT * INTO STRICT q FROM commercial_private.quotes WHERE id=op.quote_id;
  SELECT * INTO STRICT fq FROM commercial_private.financial_quotes WHERE quote_id=q.id AND subscription_id=s.id AND store_id=s.store_id
   AND mode='pix_proportional' AND environment=p_environment AND account_id=p_account::text;
  IF fq.charge_cents<>amount OR fq.activation_on<>due OR a.due_on<>due OR ref<>op.external_reference
   OR (p_snapshot->>'status' IN ('RECEIVED','CONFIRMED') AND ((p_snapshot->>'paidOn') IS NULL
     OR (p_snapshot->>'paidOn')::date>fq.activation_on))
  THEN RAISE EXCEPTION 'BILLING_INVALID_AMOUNT';END IF;
  kind_value:='proportional';end_on:=fq.renewal_on;
 ELSE
  IF provider_sub<>s.provider_id OR s.first_due_on IS NULL OR due<s.first_due_on THEN RAISE EXCEPTION 'BILLING_IDENTITY_MISMATCH';END IF;
  anchor:=extract(day from s.first_due_on)::integer;
  IF extract(day from due)::integer<>least(anchor,extract(day from (date_trunc('month',due)+interval '1 month - 1 day'))::integer)
  THEN RAISE EXCEPTION 'BILLING_IDENTITY_MISMATCH';END IF;
  end_on:=(date_trunc('month',due)+interval '1 month')::date
    +least(anchor,extract(day from (date_trunc('month',due)+interval '2 months - 1 day'))::integer)-1;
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
   SELECT count(*) INTO count_ops FROM commercial_private.operations x JOIN commercial_private.financial_quotes t ON t.quote_id=x.quote_id
    WHERE x.contract_id=s.id AND x.environment=p_environment AND x.account_id=p_account::text
      AND x.state IN ('reserved','pending','reconciling') AND x.scheduled_for=due AND t.mode='next_renewal';
   IF count_ops>1 THEN RAISE EXCEPTION 'BILLING_SCHEDULED_RENEWAL_REVIEW';END IF;
   IF count_ops=1 THEN
    SELECT x.* INTO STRICT op FROM commercial_private.operations x JOIN commercial_private.financial_quotes t ON t.quote_id=x.quote_id
     WHERE x.contract_id=s.id AND x.environment=p_environment AND x.account_id=p_account::text
       AND x.state IN ('reserved','pending','reconciling') AND x.scheduled_for=due AND t.mode='next_renewal';
    SELECT * INTO STRICT q FROM commercial_private.quotes WHERE id=op.quote_id;
    expected:=q.bundle_monthly_cents;
   ELSE
    SELECT coalesce(sum(i.monthly_line_cents),0) INTO expected FROM commercial_private.subscription_items i
     WHERE i.subscription_id=s.id AND i.store_id=s.store_id AND commercial_private.item_paid_at(i.id,due-1);
   END IF;
  END IF;
  IF expected<>amount OR expected<500 THEN RAISE EXCEPTION 'BILLING_INVALID_AMOUNT';END IF;
 END IF;
 INSERT INTO commercial_private.operation_payment_bindings(operation_id,quote_id,subscription_id,store_id,environment,account_id,
   provider_payment_id,charge_cents,coverage_from,coverage_until_exclusive,kind,financial_quote_id)
 VALUES(op.id,q.id,s.id,s.store_id,p_environment,p_account::text,payment,amount,due,end_on,kind_value,fq.id) RETURNING * INTO b;
 IF kind_value='renewal' AND op.id IS NULL THEN
  INSERT INTO commercial_private.payment_binding_lines(binding_id,subscription_item_id,allocated_cents)
   SELECT b.id,i.id,i.monthly_line_cents FROM commercial_private.subscription_items i
   WHERE i.subscription_id=s.id AND i.store_id=s.store_id AND commercial_private.item_paid_at(i.id,due-1);
  IF (SELECT coalesce(sum(l.allocated_cents),0) FROM commercial_private.payment_binding_lines l WHERE binding_id=b.id)<>amount
   THEN RAISE EXCEPTION 'BILLING_ALLOCATION_SUM';END IF;
 END IF;
 RETURN b;
END $$;
REVOKE ALL ON FUNCTION billing_private.bind_bundle_payment(text,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
