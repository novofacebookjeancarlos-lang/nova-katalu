BEGIN;
SET LOCAL lock_timeout='5s';

-- Database operators require an external owner approval before enabling a grant.
-- No production grant is created by this migration.
CREATE TABLE billing_private.initial_sale_grants (
  approval_id uuid PRIMARY KEY,
  store_id uuid NOT NULL UNIQUE,
  actor_id uuid NOT NULL,
  account_id uuid NOT NULL,
  offer_code text NOT NULL REFERENCES commercial_private.offer_definitions(code),
  monthly_cents integer NOT NULL CHECK (monthly_cents >= 500),
  approval_reference text NOT NULL CHECK (length(btrim(approval_reference)) BETWEEN 8 AND 240),
  enabled_at timestamptz NOT NULL,
  enabled_by name NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at - enabled_at = interval '2 hours'),
  operation_id uuid UNIQUE,
  accepted_at timestamptz,
  revoked_at timestamptz,
  revoked_by name,
  revocation_reason text,
  CHECK ((operation_id IS NULL) = (accepted_at IS NULL)),
  CHECK ((revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL) OR
    (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND
     revocation_reason IS NOT NULL AND length(btrim(revocation_reason)) BETWEEN 8 AND 240))
);
ALTER TABLE billing_private.initial_sale_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON billing_private.initial_sale_grants FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON TABLE billing_private.initial_sale_grants IS
  'Audited one-time exception for initial subscription placement. IDs survive a tenant deletion for financial audit.';

CREATE FUNCTION billing_private.enable_initial_sale(
  p_approval uuid,p_store uuid,p_actor uuid,p_account uuid,
  p_offer_code text,p_monthly_cents integer,p_approval_reference text
) RETURNS timestamptz LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE grant_row billing_private.initial_sale_grants%ROWTYPE; enabled timestamptz;
BEGIN
  PERFORM personalized_private.lock_shop(p_store);
  SELECT * INTO grant_row FROM billing_private.initial_sale_grants WHERE approval_id=p_approval FOR UPDATE;
  IF FOUND THEN
    IF (grant_row.store_id,grant_row.actor_id,grant_row.account_id,grant_row.offer_code,
      grant_row.monthly_cents,grant_row.approval_reference) IS DISTINCT FROM
      (p_store,p_actor,p_account,p_offer_code,p_monthly_cents,p_approval_reference)
    THEN RAISE EXCEPTION 'BILLING_INITIAL_APPROVAL_CONFLICT'; END IF;
    RETURN grant_row.expires_at;
  END IF;
  IF NOT commercial_private.owner_verified(p_store,p_actor)
    OR NOT public.commercial_verify_account('production',p_account::text)
    OR EXISTS (SELECT 1 FROM billing_private.accounts
      WHERE environment='production' AND account_id=p_account AND production_sales_approved)
    OR NOT EXISTS (SELECT 1 FROM commercial_private.offer_definitions
      WHERE code=p_offer_code AND kind='base')
  THEN RAISE EXCEPTION 'BILLING_INITIAL_APPROVAL_SCOPE' USING ERRCODE='42501'; END IF;
  IF EXISTS (SELECT 1 FROM public.subscriptions WHERE store_id=p_store AND kind='plan')
  THEN RAISE EXCEPTION 'BILLING_INITIAL_ALREADY_STARTED'; END IF;
  enabled:=clock_timestamp();
  INSERT INTO billing_private.initial_sale_grants (
    approval_id,store_id,actor_id,account_id,offer_code,monthly_cents,
    approval_reference,enabled_at,enabled_by,expires_at)
  VALUES (p_approval,p_store,p_actor,p_account,p_offer_code,p_monthly_cents,
    p_approval_reference,enabled,session_user,enabled+interval '2 hours');
  RETURN enabled+interval '2 hours';
END $$;
REVOKE ALL ON FUNCTION billing_private.enable_initial_sale(uuid,uuid,uuid,uuid,text,integer,text)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION billing_private.revoke_initial_sale(p_approval uuid,p_reason text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE revoked timestamptz;
BEGIN
  UPDATE billing_private.initial_sale_grants
  SET revoked_at=clock_timestamp(),revoked_by=session_user,revocation_reason=p_reason
  WHERE approval_id=p_approval AND revoked_at IS NULL
  RETURNING revoked_at INTO revoked;
  IF FOUND THEN RETURN revoked; END IF;
  SELECT revoked_at INTO STRICT revoked FROM billing_private.initial_sale_grants WHERE approval_id=p_approval;
  RETURN revoked;
END $$;
REVOKE ALL ON FUNCTION billing_private.revoke_initial_sale(uuid,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION billing_private.production_sales_allowed(p_account uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS (SELECT 1 FROM billing_private.accounts
   WHERE environment='production' AND account_id=p_account AND production_sales_approved FOR SHARE)
$$;
REVOKE ALL ON FUNCTION billing_private.production_sales_allowed(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Presentation preflight only. Allocation and outgoing requests must acquire a database claim.
CREATE FUNCTION public.billing_initial_sale_allowed(p_store uuid,p_actor uuid,p_account uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $$
 SELECT commercial_private.owner_verified(p_store,p_actor)
   AND public.commercial_verify_account('production',p_account::text)
   AND (billing_private.production_sales_allowed(p_account) OR EXISTS (
     SELECT 1 FROM billing_private.initial_sale_grants g
     WHERE g.store_id=p_store AND g.actor_id=p_actor AND g.account_id=p_account
       AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp()
   ))
$$;
REVOKE ALL ON FUNCTION public.billing_initial_sale_allowed(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.billing_initial_sale_allowed(uuid,uuid,uuid) TO service_role;

-- Check the immutable quote and lock the grant against revocation until commit.
-- Allow the unbound grant only during acceptance. Claims must use the bound operation.
CREATE FUNCTION billing_private.controlled_initial_sale(
  p_store uuid,p_actor uuid,p_account uuid,p_operation uuid,p_quote uuid,p_bind boolean
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE grant_row billing_private.initial_sale_grants%ROWTYPE;
BEGIN
  SELECT * INTO grant_row FROM billing_private.initial_sale_grants
  WHERE store_id=p_store AND actor_id=p_actor AND account_id=p_account FOR UPDATE;
  IF NOT FOUND OR grant_row.revoked_at IS NOT NULL OR grant_row.expires_at<=clock_timestamp()
   OR (p_bind AND grant_row.operation_id IS NOT NULL)
   OR (NOT p_bind AND grant_row.operation_id IS DISTINCT FROM p_operation)
  THEN RETURN false; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM commercial_private.quotes q
    JOIN commercial_private.quote_items i ON i.quote_id=q.id
    WHERE q.id=p_quote AND q.store_id=p_store AND q.actor_id=p_actor
      AND q.environment='production' AND q.account_id=p_account::text
      AND q.change_kind='initial' AND q.currency='BRL' AND q.bundle_monthly_cents=grant_row.monthly_cents
      AND i.kind='base' AND i.offer_code=grant_row.offer_code AND i.quantity=1
      AND i.monthly_line_cents=grant_row.monthly_cents
      AND NOT EXISTS (SELECT 1 FROM commercial_private.quote_items other
        WHERE other.quote_id=q.id AND other.offer_code<>i.offer_code)
  ) THEN RETURN false; END IF;
  IF p_bind THEN
    UPDATE billing_private.initial_sale_grants SET operation_id=p_operation,accepted_at=clock_timestamp()
    WHERE approval_id=grant_row.approval_id;
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION billing_private.controlled_initial_sale(uuid,uuid,uuid,uuid,uuid,boolean)
  FROM PUBLIC,anon,authenticated,service_role;

-- Reuses the canonical acceptance transaction and all existing replay semantics.
CREATE FUNCTION billing_private.enforce_initial_sale_grant()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.environment='production' AND NOT billing_private.production_sales_allowed(NEW.account_id::uuid) AND
    (NEW.operation_kind IS DISTINCT FROM 'initial' OR NOT billing_private.controlled_initial_sale(
      NEW.store_id,NEW.actor_id,NEW.account_id::uuid,NEW.id,NEW.quote_id,true))
  THEN RAISE EXCEPTION 'BILLING_BUNDLE_CREATION_DISABLED' USING ERRCODE='42501'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION billing_private.enforce_initial_sale_grant() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER enforce_initial_sale_grant AFTER INSERT ON commercial_private.operations
FOR EACH ROW EXECUTE FUNCTION billing_private.enforce_initial_sale_grant();

CREATE OR REPLACE FUNCTION public.billing_bundle_target(p_store uuid,p_actor uuid,p_environment text,p_account uuid,p_operation uuid,p_allocate boolean)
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
  IF p_environment='production' AND NOT billing_private.production_sales_allowed(p_account) AND
    (kind_value<>'initial' OR NOT billing_private.controlled_initial_sale(
      p_store,p_actor,p_account,p_operation,q.id,false))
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

-- A claim authorizes one immediate provider call. Any definitive remote rejection may
-- release the existing subscription claim; failures with an uncertain result keep it.
CREATE FUNCTION public.billing_claim_initial_bundle(
  p_store uuid,p_actor uuid,p_environment text,p_account uuid,p_operation uuid,
  p_stage text,p_customer text DEFAULT NULL
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE target jsonb; sub_id uuid;
BEGIN
  IF p_stage IS NULL OR p_stage NOT IN ('customer','subscription') OR
    (p_stage='customer' AND p_customer IS NOT NULL) OR
    (p_stage='subscription' AND (p_customer IS NULL OR p_customer !~ '^cus_[a-zA-Z0-9_]+$'))
  THEN RETURN false; END IF;
  target:=public.billing_bundle_target(p_store,p_actor,p_environment,p_account,p_operation,false);
  IF target->>'kind'<>'initial' OR target->>'state'<>'pending'
    OR (target->>'reserved')::boolean IS DISTINCT FROM true
    OR (target->>'validUntil')::timestamptz IS NULL
    OR (target->>'validUntil')::timestamptz<=clock_timestamp()
    OR (p_environment='production' AND NOT billing_private.production_sales_allowed(p_account) AND
      NOT billing_private.controlled_initial_sale(
        p_store,p_actor,p_account,p_operation,(target->>'quoteId')::uuid,false))
  THEN RETURN false; END IF;
  sub_id:=(target->>'subscriptionId')::uuid;
  IF p_stage='customer' THEN
    UPDATE public.subscriptions SET customer_creating_since=clock_timestamp()
    WHERE id=sub_id AND store_id=p_store AND kind='plan' AND provider_id IS NULL
      AND customer_ref IS NULL AND customer_creating_since IS NULL;
  ELSE
    UPDATE public.subscriptions SET creating_since=clock_timestamp(),customer_ref=p_customer
    WHERE id=sub_id AND store_id=p_store AND kind='plan' AND provider_id IS NULL
      AND creating_since IS NULL AND customer_ref=p_customer
      AND monthly_cents=(target->>'amountCents')::integer;
  END IF;
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.billing_claim_initial_bundle(uuid,uuid,text,uuid,uuid,text,text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.billing_claim_initial_bundle(uuid,uuid,text,uuid,uuid,text,text) TO service_role;
COMMIT;
