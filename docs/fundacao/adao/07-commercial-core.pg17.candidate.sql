-- CANDIDATO ADÃO 03: executar somente em PostgreSQL 17 DESCARTÁVEL com schema base já aplicado.
-- Não colocar em supabase/migrations; não habilitar em clientes nem no Supabase oficial.
-- Requer revisão independente de Roberto/Eva, base de dados de teste e transações simuladas.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE SCHEMA IF NOT EXISTS commercial_private;
REVOKE ALL ON SCHEMA commercial_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA commercial_private TO service_role;

-- Oferta e versão: o catálogo legado permanece fonte da habilitação do produto já comercializado;
-- esta tabela representa somente snapshots versionados para o futuro. A ativação requer
-- projeção explícita com controle da feature vigente. Não faz vendas diretamente.
CREATE TABLE commercial_private.offers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), service_code text NOT NULL
   CHECK(service_code ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$' AND length(service_code)<=80),
 price_version text NOT NULL CHECK(length(price_version) BETWEEN 1 AND 80),
 label text NOT NULL CHECK(length(label) BETWEEN 1 AND 140),
 currency text NOT NULL DEFAULT 'BRL' CHECK(currency='BRL'),
 cycle text NOT NULL CHECK(cycle IN ('MONTHLY','ONE_TIME')),
 unit_cents integer NOT NULL CHECK(unit_cents > 0),
 min_quantity integer NOT NULL CHECK(min_quantity BETWEEN 1 AND 10000),
 max_quantity integer NOT NULL CHECK(max_quantity BETWEEN 1 AND 10000),
 limits jsonb NOT NULL CHECK(jsonb_typeof(limits)='object'),
 sellable boolean NOT NULL DEFAULT false, feature_enabled boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(service_code,price_version),
 UNIQUE(id,service_code,price_version,cycle,currency,unit_cents),
 CHECK(max_quantity>=min_quantity AND (cycle<>'MONTHLY' OR (min_quantity=1 AND max_quantity=1))),
 CHECK(unit_cents::bigint*max_quantity::bigint<=2147483647)
);
-- Sales status is moved to offer_availability in candidate 11, not the immutable offer.

CREATE TABLE commercial_private.quotes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid NOT NULL REFERENCES public.stores(id),
 actor_id uuid NOT NULL REFERENCES auth.users(id),
 offer_id uuid NOT NULL, service_code text NOT NULL, price_version text NOT NULL,
 environment text NOT NULL CHECK(environment IN ('sandbox','production')),
 account_id text NOT NULL CHECK(length(account_id) BETWEEN 2 AND 120),
 currency text NOT NULL DEFAULT 'BRL' CHECK(currency='BRL'),
 cycle text NOT NULL CHECK(cycle IN ('MONTHLY','ONE_TIME')),
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 10000),
 unit_cents integer NOT NULL CHECK(unit_cents>0), total_cents integer NOT NULL CHECK(total_cents>0),
 limits jsonb NOT NULL CHECK(jsonb_typeof(limits)='object'),
 issued_on date NOT NULL,expires_on date NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(offer_id,service_code,price_version,cycle,currency,unit_cents)
  REFERENCES commercial_private.offers(id,service_code,price_version,cycle,currency,unit_cents),
 UNIQUE(id,store_id,actor_id,environment,account_id),
 UNIQUE(id,service_code,cycle),
 CHECK(expires_on>=issued_on),
 CHECK(quantity=1 OR cycle='ONE_TIME'),
 CHECK(unit_cents::bigint*quantity::bigint=total_cents::bigint)
);
CREATE INDEX commercial_quotes_tenant ON commercial_private.quotes(store_id,actor_id,environment,account_id,expires_on);

CREATE TABLE commercial_private.operations (
 id uuid PRIMARY KEY,
 quote_id uuid NOT NULL,
 store_id uuid NOT NULL,actor_id uuid NOT NULL,
 environment text NOT NULL CHECK(environment IN ('sandbox','production')),
 account_id text NOT NULL,
 idempotency_key uuid NOT NULL,
 service_code text NOT NULL,cycle text NOT NULL CHECK(cycle IN ('MONTHLY','ONE_TIME')),
 request_fingerprint text NOT NULL CHECK(length(request_fingerprint) BETWEEN 16 AND 500),
 external_reference text NOT NULL UNIQUE CHECK(length(external_reference) BETWEEN 1 AND 150),
 state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','pending','reconciling','confirmed','failed')),
 contract_id uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(quote_id),
 UNIQUE(environment,account_id,store_id,idempotency_key),
 FOREIGN KEY(quote_id,service_code,cycle) REFERENCES commercial_private.quotes(id,service_code,cycle),
 FOREIGN KEY(quote_id,store_id,actor_id,environment,account_id)
  REFERENCES commercial_private.quotes(id,store_id,actor_id,environment,account_id),
 FOREIGN KEY(contract_id,store_id) REFERENCES public.subscriptions(id,store_id)
);
CREATE UNIQUE INDEX commercial_one_pending_recurring_service ON commercial_private.operations(store_id,environment,account_id,service_code)
 WHERE cycle='MONTHLY' AND state IN ('reserved','pending','reconciling');
CREATE INDEX commercial_operations_reconcile ON commercial_private.operations(environment,account_id,state,created_at)
 WHERE state IN ('reserved','pending','reconciling');

-- Charge remains public.billing_charges, subscription remains public.subscriptions.
-- One immutable coverage interval per recognized charge (no local copy of invoice).
CREATE TABLE commercial_private.coverage (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid NOT NULL,contract_id uuid NOT NULL,
 environment text NOT NULL CHECK(environment IN ('sandbox','production')),
 account_id text NOT NULL CHECK(length(account_id) BETWEEN 2 AND 120),
 charge_id text NOT NULL,
 start_on date NOT NULL,end_exclusive date NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(contract_id,store_id) REFERENCES public.subscriptions(id,store_id),
 FOREIGN KEY(charge_id) REFERENCES public.billing_charges(provider_payment_id),
 UNIQUE(contract_id,charge_id),
 CHECK(start_on<end_exclusive)
);
CREATE INDEX commercial_coverage_query ON commercial_private.coverage(store_id,environment,account_id,contract_id,start_on,end_exclusive);
-- A charge ID from another store/contract/account MUST NOT become coverage here.
-- Provider account mapping comes from Roberto's proposed billing_private.accounts.
CREATE FUNCTION commercial_private.validate_coverage_identity() RETURNS trigger
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.subscriptions s JOIN public.billing_charges c
  ON c.entitlement_id=s.id AND c.store_id=s.store_id
  WHERE s.id=NEW.contract_id AND s.store_id=NEW.store_id
   AND c.provider_payment_id=NEW.charge_id AND s.provider_environment=NEW.environment)
 OR NOT EXISTS(SELECT 1 FROM billing_private.accounts b
  WHERE b.environment=NEW.environment AND b.account_id::text=NEW.account_id)
 THEN RAISE EXCEPTION 'COMMERCIAL_COVERAGE_SCOPE_DENIED'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER commercial_coverage_scope BEFORE INSERT ON commercial_private.coverage
 FOR EACH ROW EXECUTE FUNCTION commercial_private.validate_coverage_identity();

CREATE TABLE commercial_private.financial_observations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 coverage_id uuid NOT NULL REFERENCES commercial_private.coverage(id),
 provider_revision bigint NOT NULL CHECK(provider_revision>0),
 state text NOT NULL CHECK(state IN ('pending','confirmed','partially_refunded','refunded','disputed','chargeback','reversed')),
 disposition text NOT NULL CHECK(disposition IN ('retain','revoke','review')),
 gross_cents integer NOT NULL CHECK(gross_cents>0),
 refunded_cents integer NOT NULL CHECK(refunded_cents>=0 AND refunded_cents<=gross_cents),
 evidence_id text NOT NULL CHECK(length(evidence_id) BETWEEN 1 AND 150),
 observed_at timestamptz NOT NULL,compensates_id uuid REFERENCES commercial_private.financial_observations(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(coverage_id,provider_revision),UNIQUE(coverage_id,evidence_id)
);
CREATE INDEX commercial_finance_latest ON commercial_private.financial_observations(coverage_id,provider_revision DESC);

CREATE TABLE commercial_private.usage_reservations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 operation_id uuid NOT NULL,store_id uuid NOT NULL,
 environment text NOT NULL CHECK(environment IN ('sandbox','production')),
 account_id text NOT NULL,contract_id uuid,
 grant_id text,resource text NOT NULL CHECK(length(resource) BETWEEN 1 AND 80),
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 2147483647),
 state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','committed','released')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(store_id,environment,account_id,operation_id,resource),
 FOREIGN KEY(contract_id,store_id) REFERENCES public.subscriptions(id,store_id),
 CHECK(num_nonnulls(contract_id,grant_id)=1)
);
CREATE INDEX commercial_usage_open ON commercial_private.usage_reservations(store_id,environment,account_id,resource)
 WHERE state='reserved';
CREATE TABLE commercial_private.audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 store_id uuid NOT NULL REFERENCES public.stores(id),operation_id uuid,
 event_type text NOT NULL CHECK(length(event_type) BETWEEN 1 AND 60),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(details)='object')
);

-- All private data hidden from client roles, including quotation and usage metadata.
ALTER TABLE commercial_private.offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial_private.quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial_private.operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial_private.coverage ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial_private.financial_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial_private.usage_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial_private.audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA commercial_private FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON commercial_private.offers TO service_role;
GRANT SELECT,INSERT ON commercial_private.quotes TO service_role;
GRANT SELECT,INSERT,UPDATE ON commercial_private.operations TO service_role;
GRANT SELECT,INSERT ON commercial_private.coverage TO service_role;
GRANT SELECT,INSERT ON commercial_private.financial_observations TO service_role;
GRANT SELECT,INSERT,UPDATE ON commercial_private.usage_reservations TO service_role;
GRANT SELECT,INSERT ON commercial_private.audit TO service_role;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA commercial_private TO service_role;

-- No UPDATE/DELETE on quotes, offers, coverage or observations, including service_role.
-- accepted quote remains tied to the exact immutable offer version.
-- Application server only; caller must be service_role, plus owner/actor verification below.
CREATE FUNCTION commercial_private.accept_quote(
 p_store uuid,p_actor uuid,p_environment text,p_account text,p_quote uuid,
 p_operation uuid,p_price_version text,p_expected_cents integer,p_at timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE q commercial_private.quotes%ROWTYPE; o commercial_private.offers%ROWTYPE;
 existing commercial_private.operations%ROWTYPE; sub public.subscriptions%ROWTYPE;
 fp text; external_ref text; rec jsonb;
BEGIN
 IF p_at IS NULL OR p_operation IS NULL OR p_store IS NULL OR p_actor IS NULL OR p_quote IS NULL
    OR p_environment NOT IN ('sandbox','production') OR p_account IS NULL
 THEN RAISE EXCEPTION 'COMMERCIAL_ACCEPT_INVALID'; END IF;
 -- Always lock quote before checking operation; a second op with another key sees the first.
 PERFORM pg_advisory_xact_lock(hashtext(p_quote::text));
 PERFORM 1 FROM public.stores WHERE id=p_store FOR UPDATE;
 SELECT * INTO q FROM commercial_private.quotes WHERE id=p_quote;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_QUOTE_NOT_FOUND'; END IF;
 IF q.store_id<>p_store OR q.actor_id<>p_actor OR q.environment<>p_environment OR q.account_id<>p_account
    OR NOT EXISTS (SELECT 1 FROM public.stores s WHERE s.id=p_store AND s.owner_id=p_actor AND s.suspended_at IS NULL)
 THEN RAISE EXCEPTION 'COMMERCIAL_SCOPE_DENIED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM billing_private.accounts b
   WHERE b.environment=p_environment AND b.account_id::text=p_account)
 THEN RAISE EXCEPTION 'COMMERCIAL_ACCOUNT_UNVERIFIED'; END IF;
 IF q.total_cents<>p_expected_cents OR q.price_version<>p_price_version
 THEN RAISE EXCEPTION 'COMMERCIAL_QUOTE_TAMPERED'; END IF;
 fp:=md5(concat_ws('|',p_store,p_actor,p_environment,p_account,p_quote,q.price_version,q.total_cents));
 SELECT * INTO existing FROM commercial_private.operations WHERE quote_id=q.id;
 IF FOUND THEN
   IF existing.request_fingerprint<>fp THEN RAISE EXCEPTION 'COMMERCIAL_IDEMPOTENCY_CONFLICT'; END IF;
   RETURN jsonb_build_object('operationId',existing.id,'reused',true,'state',existing.state,'quoteId',existing.quote_id);
 END IF;
 -- No cross-quote reuse of operationId/key; database also enforces UNIQUEs.
 SELECT * INTO existing FROM commercial_private.operations
 WHERE id=p_operation OR (store_id=p_store AND environment=p_environment AND account_id=p_account AND idempotency_key=p_operation);
 IF FOUND THEN RAISE EXCEPTION 'COMMERCIAL_IDEMPOTENCY_CONFLICT'; END IF;
 SELECT * INTO o FROM commercial_private.offers WHERE id=q.offer_id;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM commercial_private.offer_availability pol
   WHERE pol.service_code=o.service_code AND pol.current_offer_id=o.id AND pol.sales_enabled AND pol.feature_enabled) OR o.price_version<>q.price_version OR
   o.service_code<>q.service_code OR o.cycle<>q.cycle OR o.unit_cents<>q.unit_cents OR
   o.limits<>q.limits OR q.issued_on> (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date OR
   q.expires_on < (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date
 THEN RAISE EXCEPTION 'COMMERCIAL_QUOTE_STALE'; END IF;
 -- SQL partial unique prevents two different pending quotes for same recurring service.
 -- Existing provider subscriptions remain the ultimate contract authority.
 IF q.cycle='MONTHLY' AND EXISTS (
  SELECT 1 FROM public.subscriptions s WHERE s.store_id=p_store AND s.kind=q.service_code
    AND s.provider_environment=p_environment AND (s.status<>'canceled'
      OR s.paid_until >= (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date))
 THEN RAISE EXCEPTION 'COMMERCIAL_CONTRACT_EXISTS'; END IF;
 external_ref:='katalu-commercial-'||p_operation::text;
 INSERT INTO commercial_private.operations(id,quote_id,store_id,actor_id,environment,account_id,
   idempotency_key,service_code,cycle,request_fingerprint,external_reference)
 VALUES(p_operation,p_quote,p_store,p_actor,p_environment,p_account,p_operation,q.service_code,q.cycle,fp,external_ref);
 INSERT INTO commercial_private.audit(store_id,operation_id,event_type)
 VALUES(p_store,p_operation,'quote_accepted');
 RETURN jsonb_build_object('operationId',p_operation,'reused',false,'state','reserved','quoteId',p_quote);
END $$;
REVOKE ALL ON FUNCTION commercial_private.accept_quote(uuid,uuid,text,text,uuid,uuid,text,integer,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION commercial_private.accept_quote(uuid,uuid,text,text,uuid,uuid,text,integer,timestamptz) TO service_role;

-- This RPC is allowed ONLY for the existing product counter. Every operation locks store
-- and rechecks the CURRENT authoritative plan limits/coverage and outstanding reservations.
-- Other resources fail closed until their existing authoritative meter is adapted.
CREATE FUNCTION commercial_private.reserve_product_creation(
 p_store uuid,p_actor uuid,p_environment text,p_account text,p_operation uuid,p_quantity integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE max_products integer; used_products integer; outstanding bigint; previous commercial_private.usage_reservations%ROWTYPE;
 plan public.subscriptions%ROWTYPE; t public.personalized_contract_terms%ROWTYPE; grant_ok boolean;
BEGIN
 IF p_quantity IS NULL OR p_quantity<1 OR p_operation IS NULL OR p_environment NOT IN ('sandbox','production')
  OR NOT EXISTS(SELECT 1 FROM public.stores s WHERE s.id=p_store AND s.owner_id=p_actor AND s.suspended_at IS NULL)
 THEN RAISE EXCEPTION 'COMMERCIAL_USAGE_DENIED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM billing_private.accounts b WHERE b.environment=p_environment AND b.account_id::text=p_account)
 THEN RAISE EXCEPTION 'COMMERCIAL_ACCOUNT_UNVERIFIED'; END IF;
 -- Locks current store row to serialize modifications even if no meter row exists yet.
 PERFORM 1 FROM public.stores WHERE id=p_store FOR UPDATE;
 -- Existing operation can only be reused if payload is exactly identical.
 SELECT * INTO previous FROM commercial_private.usage_reservations
  WHERE store_id=p_store AND environment=p_environment AND account_id=p_account
   AND operation_id=p_operation AND resource='products' FOR UPDATE;
 IF FOUND THEN
   IF previous.quantity<>p_quantity OR previous.state='released' THEN RAISE EXCEPTION 'COMMERCIAL_USAGE_CONFLICT'; END IF;
   RETURN jsonb_build_object('reservationId',previous.id,'reused',true,'usedAfter',NULL);
 END IF;
 SELECT * INTO plan FROM public.subscriptions s WHERE s.store_id=p_store AND s.kind='plan'
   AND s.provider_environment=p_environment AND s.status IN ('active','late') FOR UPDATE;
 IF NOT FOUND OR plan.paid_until IS NULL OR plan.paid_until<(now() AT TIME ZONE 'America/Sao_Paulo')::date
  OR plan.provider_id IS NULL THEN RAISE EXCEPTION 'COMMERCIAL_ENTITLEMENT_DENIED'; END IF;
 -- Restrict to verified existing financial authority until commercial coverage is rolled out.
 SELECT public.store_access_allowed(p_store) INTO grant_ok;
 IF grant_ok IS NOT TRUE THEN RAISE EXCEPTION 'COMMERCIAL_ENTITLEMENT_DENIED'; END IF;
 SELECT pct.* INTO t FROM public.personalized_contract_state pcs
  JOIN public.personalized_contract_terms pct ON pct.id=pcs.active_terms_id AND pct.contract_id=pcs.contract_id
  WHERE pcs.store_id=p_store AND pcs.contract_id=plan.id;
 IF NOT FOUND OR t.max_products IS NULL THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE'; END IF;
 max_products:=t.max_products;
 SELECT c.product_count INTO used_products FROM public.personalized_usage_counters c WHERE c.store_id=p_store FOR UPDATE;
 IF used_products IS NULL THEN RAISE EXCEPTION 'COMMERCIAL_METER_UNAVAILABLE'; END IF;
 SELECT coalesce(sum(r.quantity),0) INTO outstanding FROM commercial_private.usage_reservations r
  WHERE r.store_id=p_store AND r.environment=p_environment AND r.account_id=p_account
    AND r.resource='products' AND r.state='reserved';
 IF used_products::bigint+outstanding+p_quantity>max_products
 THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED'; END IF;
 INSERT INTO commercial_private.usage_reservations(operation_id,store_id,environment,account_id,contract_id,resource,quantity)
 VALUES(p_operation,p_store,p_environment,p_account,plan.id,'products',p_quantity) RETURNING * INTO previous;
 INSERT INTO commercial_private.audit(store_id,operation_id,event_type)
 VALUES(p_store,p_operation,'usage_reserved');
 RETURN jsonb_build_object('reservationId',previous.id,'reused',false,
    'usedAfter',used_products::bigint+outstanding+p_quantity);
END $$;
REVOKE ALL ON FUNCTION commercial_private.reserve_product_creation(uuid,uuid,text,text,uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION commercial_private.reserve_product_creation(uuid,uuid,text,text,uuid,integer) TO service_role;

-- Public API wrapper names, but callable ONLY by service_role. No SECURITY DEFINER.
-- Reads for the new engine do not authorize current production access.
CREATE FUNCTION public.commercial_read_offer(p_offer uuid) RETURNS jsonb
 LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT to_jsonb(o) FROM commercial_private.offers o WHERE o.id=p_offer
$$;
CREATE FUNCTION public.commercial_verify_account(p_environment text,p_account text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM billing_private.accounts b JOIN public.platform_billing_environment cfg
  ON cfg.singleton=true AND cfg.environment=b.environment
  WHERE b.environment=p_environment AND b.account_id::text=p_account)
$$;
CREATE FUNCTION public.commercial_read_quote(p_store uuid,p_actor uuid,p_environment text,p_account text,p_quote uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT to_jsonb(q) FROM commercial_private.quotes q JOIN public.stores s
   ON s.id=q.store_id AND s.owner_id=p_actor AND s.suspended_at IS NULL
 WHERE q.id=p_quote AND q.store_id=p_store AND q.actor_id=p_actor
   AND q.environment=p_environment AND q.account_id=p_account
$$;
CREATE FUNCTION public.commercial_accept_quote(p_store uuid,p_actor uuid,p_environment text,p_account text,
 p_quote uuid,p_operation uuid,p_price_version text,p_expected_cents integer,p_at timestamptz)
 RETURNS jsonb LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $$
 SELECT commercial_private.accept_quote(p_store,p_actor,p_environment,p_account,p_quote,
   p_operation,p_price_version,p_expected_cents,p_at)
$$;
CREATE FUNCTION public.commercial_read_operation(p_store uuid,p_actor uuid,p_environment text,p_account text,p_operation uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT jsonb_build_object('operationId',o.id,'idempotencyKey',o.idempotency_key,
  'storeId',o.store_id,'actorId',o.actor_id,
  'provider',jsonb_build_object('environment',o.environment,'accountId',o.account_id),
  'requestFingerprint',o.request_fingerprint,'state',o.state,
  'intent',jsonb_build_object('id',o.id,'operationId',o.id,'idempotencyKey',o.idempotency_key,
   'quoteId',q.id,'offerId',q.offer_id,'storeId',q.store_id,'actorId',q.actor_id,
   'provider',jsonb_build_object('environment',o.environment,'accountId',o.account_id),
   'serviceCode',q.service_code,'kind',CASE WHEN q.cycle='MONTHLY' THEN 'recurring' ELSE 'one_time' END,
   'currency',q.currency,'amountCents',q.total_cents,'priceVersion',q.price_version,
   'externalReference',o.external_reference,'separateSubscription',q.cycle='MONTHLY'))
 FROM commercial_private.operations o JOIN commercial_private.quotes q ON q.id=o.quote_id
 JOIN public.stores s ON s.id=o.store_id AND s.owner_id=p_actor
 WHERE o.id=p_operation AND o.store_id=p_store AND o.actor_id=p_actor
  AND o.environment=p_environment AND o.account_id=p_account
$$;
CREATE FUNCTION public.commercial_read_coverage(p_store uuid,p_environment text,p_account text)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) FROM commercial_private.coverage c
 WHERE c.store_id=p_store AND c.environment=p_environment AND c.account_id=p_account
$$;
CREATE FUNCTION public.commercial_read_observations(p_store uuid,p_environment text,p_account text)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object(
 'observationId',f.id,'chargeId',c.charge_id,'contractId',c.contract_id,'storeId',c.store_id,
 'provider',jsonb_build_object('environment',c.environment,'accountId',c.account_id),
 'revision',f.provider_revision,'observedAt',f.observed_at,'financialState',f.state,
 'disposition',f.disposition,'evidenceVerified',true,
 'grossCents',f.gross_cents,'refundedCents',f.refunded_cents,
 'compensatesObservationId',f.compensates_id)), '[]'::jsonb)
 FROM commercial_private.financial_observations f JOIN commercial_private.coverage c ON c.id=f.coverage_id
 WHERE c.store_id=p_store AND c.environment=p_environment AND c.account_id=p_account
$$;
-- Concessões: no authoritative single contract yet; FAIL CLOSED rather than copy pilot rules.
CREATE FUNCTION public.commercial_read_grants(p_store uuid,p_environment text,p_account text)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
 BEGIN RAISE EXCEPTION 'COMMERCIAL_GRANTS_NOT_HOMOLOGATED'; END $$;
CREATE FUNCTION public.commercial_read_usage(p_store uuid,p_environment text,p_account text)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('storeId',p_store,
  'provider',jsonb_build_object('environment',p_environment,'accountId',p_account),
  'resource','products','used',product_count,'version',updated_at::text)), '[]'::jsonb)
 FROM public.personalized_usage_counters WHERE store_id=p_store AND initialized_at IS NOT NULL
$$;
CREATE FUNCTION public.commercial_reserve_product_creation(p_store uuid,p_actor uuid,p_environment text,p_account text,
 p_operation uuid,p_quantity integer) RETURNS jsonb LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $$
 SELECT commercial_private.reserve_product_creation(p_store,p_actor,p_environment,p_account,p_operation,p_quantity)
$$;
-- Intentionally NOT SECURITY DEFINER: service_role required; no anon/authenticated EXECUTE.
REVOKE ALL ON FUNCTION public.commercial_read_offer(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.commercial_verify_account(text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.commercial_read_quote(uuid,uuid,text,text,uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.commercial_accept_quote(uuid,uuid,text,text,uuid,uuid,text,integer,timestamptz) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.commercial_read_operation(uuid,uuid,text,text,uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.commercial_read_coverage(uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.commercial_read_observations(uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.commercial_read_grants(uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.commercial_read_usage(uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.commercial_reserve_product_creation(uuid,uuid,text,text,uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_read_offer(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.commercial_verify_account(text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.commercial_read_quote(uuid,uuid,text,text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.commercial_accept_quote(uuid,uuid,text,text,uuid,uuid,text,integer,timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.commercial_read_operation(uuid,uuid,text,text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.commercial_read_coverage(uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.commercial_read_observations(uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.commercial_read_grants(uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.commercial_read_usage(uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.commercial_reserve_product_creation(uuid,uuid,text,text,uuid,integer) TO service_role;

-- IMPORTANT: full operation commit/release must follow the products transaction (Felipe),
-- not a second independent API call. No grants to ordinary users; no webhook modifications.
COMMIT;
