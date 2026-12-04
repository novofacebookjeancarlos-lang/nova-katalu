-- AGENTE FELIPE — PROPOSTA, NÃO APLICADA AO SUPABASE.
-- Commerce-specific durable MP inbox; no Asaas infrastructure duplication.
-- APPLY ONLY to isolated DB cloned from reviewed baseline after coordinator approval.
-- Requires prior reviewing the deployed record_storefront_payment function.
-- All provider access tokens remain in commerce_connections; account history stores NO secrets.

CREATE TABLE public.storefront_mp_accounts (
 store_id uuid NOT NULL REFERENCES public.stores(id),
 environment text NOT NULL CHECK (environment IN ('sandbox','production')),
 merchant_id text NOT NULL CHECK (merchant_id ~ '^[0-9]{1,24}$'),
 first_seen_at timestamptz NOT NULL DEFAULT now(),
 disconnected_at timestamptz,
 PRIMARY KEY (store_id, environment, merchant_id)
);
ALTER TABLE public.storefront_mp_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storefront_mp_accounts FROM PUBLIC, anon, authenticated;
GRANT SELECT,INSERT,UPDATE ON public.storefront_mp_accounts TO service_role;

CREATE TABLE public.storefront_mp_inbox (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 provider text NOT NULL DEFAULT 'mercadopago' CHECK (provider = 'mercadopago'),
 environment text NOT NULL CHECK (environment IN ('sandbox','production')),
 merchant_id text NOT NULL CHECK (merchant_id ~ '^[0-9]{1,24}$'),
 payment_id text NOT NULL CHECK (payment_id ~ '^[0-9]{1,24}$'),
 delivery_hash text NOT NULL CHECK (delivery_hash ~ '^[0-9a-f]{64}$'),
 state text NOT NULL DEFAULT 'queued'
   CHECK (state IN ('queued','processing','retry','waiting_authorization','quarantined','done')),
 attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 12),
 received_at timestamptz NOT NULL DEFAULT now(),
 next_attempt_at timestamptz NOT NULL DEFAULT now(),
 lease_until timestamptz,
 lease_token uuid,
 last_reason text,
 finished_at timestamptz,
 UNIQUE(environment, merchant_id, delivery_hash)
);
CREATE INDEX storefront_mp_inbox_due ON public.storefront_mp_inbox
(next_attempt_at,id) WHERE state IN ('queued','retry','processing','waiting_authorization');
CREATE UNIQUE INDEX storefront_mp_one_active_payment
 ON public.storefront_mp_inbox(environment,merchant_id,payment_id)
 WHERE state='processing';
ALTER TABLE public.storefront_mp_inbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storefront_mp_inbox FROM PUBLIC, anon, authenticated;
GRANT SELECT,INSERT,UPDATE ON public.storefront_mp_inbox TO service_role;
GRANT USAGE,SELECT ON SEQUENCE public.storefront_mp_inbox_id_seq TO service_role;

CREATE TABLE public.storefront_mp_payments (
 environment text NOT NULL CHECK (environment IN ('sandbox','production')),
 merchant_id text NOT NULL CHECK (merchant_id ~ '^[0-9]{1,24}$'),
 payment_id text NOT NULL CHECK (payment_id ~ '^[0-9]{1,24}$'),
 store_id uuid NOT NULL REFERENCES public.stores(id),
 order_id uuid NOT NULL,
 amount_cents integer NOT NULL CHECK(amount_cents>0),
 provider_status text NOT NULL,
 disposition text NOT NULL CHECK(disposition IN ('applied','extra_payment','extra_refunded','review')),
 last_seen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 provider_updated_at timestamptz,
 PRIMARY KEY(environment,merchant_id,payment_id),
 FOREIGN KEY (store_id,order_id) REFERENCES public.orders(store_id,id)
);
CREATE INDEX storefront_mp_payments_order ON public.storefront_mp_payments(store_id,order_id);
CREATE TABLE public.storefront_mp_verified_links (
 environment text NOT NULL CHECK(environment IN ('sandbox','production')),
 merchant_id text NOT NULL CHECK(merchant_id ~ '^[0-9]{1,24}$'),
 payment_id text NOT NULL CHECK(payment_id ~ '^[0-9]{1,24}$'),
 store_id uuid NOT NULL,
 order_id uuid NOT NULL,
 mode text NOT NULL CHECK(mode IN ('pro','pix','card')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(environment,merchant_id,payment_id),
 FOREIGN KEY(store_id,order_id) REFERENCES public.orders(store_id,id)
);
ALTER TABLE public.storefront_mp_verified_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storefront_mp_verified_links FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.storefront_mp_verified_links TO service_role;
ALTER TABLE public.storefront_mp_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storefront_mp_payments FROM PUBLIC, anon, authenticated;
GRANT SELECT,INSERT,UPDATE ON public.storefront_mp_payments TO service_role;

-- Only sanitized financial facts, no PAN, CVV, tokens, raw payload or buyer PII.
CREATE TABLE public.storefront_mp_observations (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 job_id bigint NOT NULL REFERENCES public.storefront_mp_inbox(id),
 environment text NOT NULL CHECK(environment IN ('sandbox','production')),
 merchant_id text NOT NULL CHECK(merchant_id ~ '^[0-9]{1,24}$'),
 payment_id text NOT NULL CHECK(payment_id ~ '^[0-9]{1,24}$'),
 order_id uuid NOT NULL,
 provider_updated_at timestamptz NOT NULL,
 observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 outcome text NOT NULL CHECK(outcome IN ('pending','paid','failed','partially_refunded','refunded','disputed')),
 amount_cents integer NOT NULL CHECK(amount_cents>0),
 event_key text NOT NULL CHECK(length(event_key) BETWEEN 8 AND 150),
 UNIQUE (environment,merchant_id,payment_id,provider_updated_at,outcome)
);
CREATE INDEX storefront_mp_observations_payment ON public.storefront_mp_observations(environment,merchant_id,payment_id,provider_updated_at DESC);
ALTER TABLE public.storefront_mp_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storefront_mp_observations FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.storefront_mp_observations TO service_role;
GRANT USAGE,SELECT ON SEQUENCE public.storefront_mp_observations_id_seq TO service_role;

-- Real remote money without sufficient order-operation proof remains visible for manual reconciliation.
CREATE TABLE public.storefront_mp_unmatched (
 environment text NOT NULL CHECK(environment IN ('sandbox','production')),
 merchant_id text NOT NULL CHECK(merchant_id ~ '^[0-9]{1,24}$'),
 payment_id text NOT NULL CHECK(payment_id ~ '^[0-9]{1,24}$'),
 store_id uuid NOT NULL,order_id uuid NOT NULL,
 amount_cents integer NOT NULL CHECK(amount_cents>0),
 provider_status text NOT NULL CHECK(length(provider_status) BETWEEN 1 AND 64),
 reason text NOT NULL CHECK(reason IN ('unbound_payment','payment_not_in_order')),
 first_seen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(environment,merchant_id,payment_id),
 FOREIGN KEY(store_id,order_id) REFERENCES public.orders(store_id,id)
);
ALTER TABLE public.storefront_mp_unmatched ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storefront_mp_unmatched FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.storefront_mp_unmatched TO service_role;

-- Release marker is installed in the same transaction as the schema.
CREATE OR REPLACE FUNCTION public.storefront_mp_schema_marker()
RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO '' AS $$
 SELECT 'felipe-mp-durable-v3'::text
$$;
REVOKE ALL ON FUNCTION public.storefront_mp_schema_marker() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_mp_schema_marker() TO service_role;

-- A supervised replay is a NEW processing attempt for the SAME provider payment,
-- never a new provider POST. No user-facing endpoint is created in this mission.
CREATE TABLE public.storefront_mp_replay_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 job_id bigint NOT NULL REFERENCES public.storefront_mp_inbox(id),
 actor_id uuid NOT NULL,
 reason_code text NOT NULL CHECK(reason_code IN
   ('REAUTH_GRANTED','PROVIDER_REPAIRED','MANUAL_REVIEW','DRIFT_CORRECTED')),
 operation_id uuid NOT NULL UNIQUE,
 before_state text NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.storefront_mp_replay_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storefront_mp_replay_audit FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.storefront_mp_replay_audit TO service_role;
GRANT USAGE,SELECT ON SEQUENCE public.storefront_mp_replay_audit_id_seq TO service_role;

CREATE OR REPLACE FUNCTION public.storefront_mp_replay(
 p_job bigint,p_actor uuid,p_reason text,p_operation uuid
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE j public.storefront_mp_inbox%rowtype;
BEGIN
 IF p_actor IS NULL OR p_operation IS NULL OR p_reason NOT IN
    ('REAUTH_GRANTED','PROVIDER_REPAIRED','MANUAL_REVIEW','DRIFT_CORRECTED') THEN
    RAISE EXCEPTION 'MP_REPLAY_INVALID'; END IF;
 IF EXISTS(SELECT 1 FROM public.storefront_mp_replay_audit WHERE operation_id=p_operation)
 THEN RETURN true; END IF;
 SELECT * INTO j FROM public.storefront_mp_inbox
  WHERE id=p_job AND state IN ('quarantined','waiting_authorization')
  FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO public.storefront_mp_replay_audit(job_id,actor_id,reason_code,operation_id,before_state)
 VALUES(p_job,p_actor,p_reason,p_operation,j.state);
 UPDATE public.storefront_mp_inbox SET
    state='queued',attempts=0,lease_token=NULL,lease_until=NULL,finished_at=NULL,
    next_attempt_at=clock_timestamp(),last_reason='AUDITED_REPLAY'
 WHERE id=p_job;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.storefront_mp_replay(bigint,uuid,text,uuid)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_mp_replay(bigint,uuid,text,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.storefront_mp_queue_metrics()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO '' AS $$
 SELECT jsonb_build_object(
  'queued',count(*) FILTER(WHERE state='queued'),
  'processing',count(*) FILTER(WHERE state='processing'),
  'waitingAuthorization',count(*) FILTER(WHERE state='waiting_authorization'),
  'quarantined',count(*) FILTER(WHERE state='quarantined'),
  'retry',count(*) FILTER(WHERE state='retry'),
  'oldestPendingAt',min(received_at) FILTER(WHERE state IN
     ('queued','retry','processing','waiting_authorization'))
 )
 FROM public.storefront_mp_inbox
$$;
REVOKE ALL ON FUNCTION public.storefront_mp_queue_metrics() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_mp_queue_metrics() TO service_role;

-- Immutable account snapshot in an attempted payment. Historical attempts
-- that cannot be conclusively backfilled must be quarantined, not guessed.
ALTER TABLE public.storefront_payment_attempts
 ADD COLUMN merchant_user_id text,
 ADD COLUMN provider_environment text CHECK (provider_environment IN ('sandbox','production'));

CREATE OR REPLACE FUNCTION public.storefront_mp_account_track()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF TG_OP = 'DELETE' THEN
   IF OLD.provider = 'mercadopago' THEN
     UPDATE public.storefront_mp_accounts SET disconnected_at=now()
      WHERE store_id=OLD.store_id AND environment=OLD.environment
        AND merchant_id=OLD.provider_user_id;
   END IF;
   RETURN OLD;
 END IF;
 IF NEW.provider='mercadopago' AND NEW.provider_user_id IS NOT NULL THEN
   INSERT INTO public.storefront_mp_accounts(store_id,environment,merchant_id,disconnected_at)
   VALUES(NEW.store_id,NEW.environment,NEW.provider_user_id,NULL)
   ON CONFLICT(store_id,environment,merchant_id)
   DO UPDATE SET disconnected_at=NULL;
   IF TG_OP='UPDATE' THEN
     IF (OLD.provider_user_id,OLD.environment)
       IS DISTINCT FROM (NEW.provider_user_id,NEW.environment) THEN
       UPDATE public.storefront_mp_accounts SET disconnected_at=clock_timestamp()
        WHERE store_id=OLD.store_id AND environment=OLD.environment
          AND merchant_id=OLD.provider_user_id;
     END IF;
   END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.storefront_mp_account_track() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER storefront_mp_account_track
AFTER INSERT OR UPDATE OR DELETE ON public.commerce_connections
FOR EACH ROW EXECUTE FUNCTION public.storefront_mp_account_track();

-- Existing connected sellers are known TODAY, but this does not prove
-- which historical seller owned an old pending payment attempt.
INSERT INTO public.storefront_mp_accounts(store_id,environment,merchant_id)
SELECT store_id,environment,provider_user_id
  FROM public.commerce_connections
 WHERE provider='mercadopago' AND provider_user_id IS NOT NULL
ON CONFLICT(store_id,environment,merchant_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.storefront_mp_snapshot_attempt()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE c record;
BEGIN
 SELECT provider_user_id,environment INTO c FROM public.commerce_connections
 WHERE store_id=NEW.store_id AND provider='mercadopago'
   AND provider_user_id IS NOT NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Conta Mercado Pago não conectada'; END IF;
 NEW.merchant_user_id:=c.provider_user_id;
 NEW.provider_environment:=c.environment;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.storefront_mp_snapshot_attempt() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER storefront_mp_snapshot_attempt
BEFORE INSERT ON public.storefront_payment_attempts
FOR EACH ROW EXECUTE FUNCTION public.storefront_mp_snapshot_attempt();
-- Do not retroactively assign merchant ID to historic attempts by current account.

-- RPC for the signed webhook receiver, SERVICE_ROLE only. ACK only after commit.
CREATE OR REPLACE FUNCTION public.storefront_mp_enqueue(
 p_environment text,p_merchant_id text,p_payment_id text,p_delivery_hash text
) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE n bigint;
BEGIN
 IF p_environment NOT IN ('sandbox','production') OR
    p_merchant_id !~ '^[0-9]{1,24}$' OR
    p_payment_id !~ '^[0-9]{1,24}$' OR
    p_delivery_hash !~ '^[0-9a-f]{64}$' THEN
   RAISE EXCEPTION 'Notificação inválida';
 END IF;
 INSERT INTO public.storefront_mp_inbox(environment,merchant_id,payment_id,delivery_hash)
 VALUES(p_environment,p_merchant_id,p_payment_id,p_delivery_hash)
 ON CONFLICT(environment,merchant_id,delivery_hash) DO NOTHING
 RETURNING id INTO n;
 IF n IS NULL THEN SELECT id INTO n FROM public.storefront_mp_inbox
  WHERE environment=p_environment AND merchant_id=p_merchant_id
  AND delivery_hash=p_delivery_hash AND payment_id=p_payment_id;
 END IF;
 IF n IS NULL THEN RAISE EXCEPTION 'Entrega conflitante'; END IF;
 RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.storefront_mp_claim(p_limit integer)
RETURNS SETOF public.storefront_mp_inbox
LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE chosen bigint; t timestamptz:=clock_timestamp();
BEGIN
 IF p_limit IS DISTINCT FROM 1 THEN RAISE EXCEPTION 'Claim individual obrigatório'; END IF;
 -- Expired leased work is never reclaimed without fencing the old token.
 WITH expired AS (
   SELECT id FROM public.storefront_mp_inbox
   WHERE state='processing' AND lease_until<=t
   ORDER BY lease_until,id LIMIT 32 FOR UPDATE SKIP LOCKED
 )
 UPDATE public.storefront_mp_inbox q
 SET state=CASE WHEN q.attempts>=12 THEN 'quarantined' ELSE 'retry' END,
     lease_token=NULL,lease_until=NULL,
     next_attempt_at=t,
     finished_at=CASE WHEN q.attempts>=12 THEN t ELSE NULL END,
     last_reason=CASE WHEN q.attempts>=12 THEN 'LEASE_EXHAUSTED' ELSE 'LEASE_EXPIRED' END
 FROM expired WHERE q.id=expired.id;

 -- An exhausted queued/retry job must NEVER exceed the attempts CHECK constraint.
 UPDATE public.storefront_mp_inbox SET state='quarantined',finished_at=t,
    last_reason='ATTEMPTS_EXHAUSTED',lease_token=NULL,lease_until=NULL
 WHERE state IN ('queued','retry','waiting_authorization') AND attempts>=12;

 SELECT q.id INTO chosen FROM public.storefront_mp_inbox q
 WHERE q.state IN ('queued','retry','waiting_authorization')
   AND q.attempts<12 AND q.next_attempt_at<=t
   AND NOT EXISTS (
     SELECT 1 FROM public.storefront_mp_inbox active
     WHERE active.environment=q.environment AND active.merchant_id=q.merchant_id
       AND active.payment_id=q.payment_id AND active.state='processing'
   )
 ORDER BY q.next_attempt_at,q.id LIMIT 1 FOR UPDATE OF q SKIP LOCKED;
 IF NOT FOUND THEN RETURN; END IF;
 BEGIN
   RETURN QUERY UPDATE public.storefront_mp_inbox q SET
     state='processing',attempts=q.attempts+1,lease_token=gen_random_uuid(),
     lease_until=clock_timestamp()+interval '180 seconds',last_reason=NULL
   WHERE q.id=chosen RETURNING q.*;
 EXCEPTION WHEN unique_violation THEN
   RETURN; -- Another worker owns the same payment.
 END;
END $$;

CREATE OR REPLACE FUNCTION public.storefront_mp_finish(
 p_id bigint,p_token uuid,p_state text,p_reason text DEFAULT NULL
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE changed integer; t timestamptz:=clock_timestamp();
BEGIN
 -- A financial 'done' is never allowed here; only fenced economic apply can ACK it.
 IF p_state IS NULL OR p_state NOT IN ('retry','quarantined','waiting_authorization')
 THEN RAISE EXCEPTION 'Estado de conclusão inválido'; END IF;
 UPDATE public.storefront_mp_inbox q SET
   state=CASE WHEN q.attempts>=12 THEN 'quarantined' ELSE p_state END,
   lease_token=NULL,lease_until=NULL,
   finished_at=CASE WHEN q.attempts>=12 OR p_state='quarantined' THEN t ELSE NULL END,
   next_attempt_at=CASE
     WHEN p_state='waiting_authorization' THEN t+interval '6 hours'
     WHEN p_state='retry' THEN t+make_interval(secs=>LEAST(3600,15*POWER(2,LEAST(q.attempts-1,8)))::integer)
     ELSE q.next_attempt_at END,
   last_reason=left(coalesce(p_reason,'RETRY'),120)
 WHERE q.id=p_id AND q.state='processing' AND q.lease_token=p_token
   AND q.lease_until>clock_timestamp();
 GET DIAGNOSTICS changed=ROW_COUNT;
 RETURN changed=1;
END $$;

-- Atomic economic effect: the same payment cannot be bound to two orders;
-- a second REAL paid payment is recorded as extra_payment rather than lost.
-- Must be called only AFTER remote proof (merchant order / unique MP recovery).
CREATE OR REPLACE FUNCTION public.storefront_mp_apply_verified(
 p_job bigint,p_lease uuid,p_environment text,p_merchant_id text,p_payment_id text,
 p_store_id uuid,p_order_id uuid,p_amount integer,p_provider_updated_at timestamptz,
 p_outcome text,p_event_key text,p_refunds jsonb
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE j public.storefront_mp_inbox%rowtype;
 o public.orders%rowtype; a public.storefront_payment_attempts%rowtype;
 previous public.storefront_mp_payments%rowtype;
 is_extra boolean; result text; t timestamptz:=clock_timestamp();
 refunded_sum bigint; refund_item jsonb;
BEGIN
 SELECT * INTO j FROM public.storefront_mp_inbox
 WHERE id=p_job AND state='processing' AND lease_token=p_lease
   AND lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN 'lease_lost'; END IF;
 IF j.lease_until<=clock_timestamp() THEN RETURN 'lease_lost'; END IF;
 IF (j.environment,j.merchant_id,j.payment_id) IS DISTINCT FROM
    (p_environment,p_merchant_id,p_payment_id) THEN
   RAISE EXCEPTION 'MP_JOB_IDENTITY_MISMATCH'; END IF;
 IF p_outcome NOT IN ('pending','paid','failed','partially_refunded','refunded','disputed')
   OR p_refunds IS NULL OR jsonb_typeof(p_refunds)<>'array'
   OR jsonb_array_length(p_refunds)>50
   OR p_provider_updated_at IS NULL OR p_provider_updated_at>t+interval '5 minutes'
   OR p_event_key IS NULL OR length(p_event_key) NOT BETWEEN 8 AND 150
   OR p_amount IS NULL OR p_amount<=0 THEN
   RAISE EXCEPTION 'MP_PROVIDER_SNAPSHOT_INVALID'; END IF;

 SELECT * INTO o FROM public.orders WHERE store_id=p_store_id AND id=p_order_id
   AND channel='online' FOR UPDATE;
 IF NOT FOUND OR o.total_cents<>p_amount THEN RAISE EXCEPTION 'MP_ORDER_MISMATCH'; END IF;
 SELECT * INTO a FROM public.storefront_payment_attempts
 WHERE store_id=p_store_id AND order_id=p_order_id FOR UPDATE;
 IF NOT FOUND OR a.merchant_user_id IS DISTINCT FROM p_merchant_id
    OR a.provider_environment IS DISTINCT FROM p_environment THEN
   RAISE EXCEPTION 'MP_HISTORICAL_SELLER_MISMATCH'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.storefront_mp_verified_links l
   WHERE l.environment=p_environment AND l.merchant_id=p_merchant_id
     AND l.payment_id=p_payment_id AND l.store_id=p_store_id
     AND l.order_id=p_order_id AND l.mode=a.payment_mode)
 THEN RAISE EXCEPTION 'MP_PAYMENT_NOT_VERIFIED'; END IF;

 -- Provider GET is the only source. Date here is remote provider revision,
 -- never webhook arrival time. Older observations cannot regress effective state.
 SELECT * INTO previous FROM public.storefront_mp_payments
 WHERE environment=p_environment AND merchant_id=p_merchant_id
   AND payment_id=p_payment_id FOR UPDATE;
 IF FOUND AND (previous.store_id,previous.order_id) IS DISTINCT FROM (p_store_id,p_order_id)
 THEN RAISE EXCEPTION 'MP_PAYMENT_ALREADY_BOUND_OTHER_ORDER'; END IF;
 IF FOUND AND previous.provider_updated_at>p_provider_updated_at THEN
   UPDATE public.storefront_mp_inbox SET state='done',lease_token=NULL,
     lease_until=NULL,finished_at=t WHERE id=p_job;
   RETURN 'stale_provider_observation';
 END IF;
 IF FOUND AND previous.provider_updated_at=p_provider_updated_at
    AND previous.provider_status<>p_outcome THEN
   RAISE EXCEPTION 'MP_SAME_REVISION_CONFLICT'; END IF;

 -- Minimal verified refund facts; no raw provider payload or card data.
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_refunds) item
   WHERE jsonb_typeof(item)<>'object' OR
     (item-'id'-'amountCents'-'status')<>'{}'::jsonb OR
     coalesce(item->>'id','') !~ '^[A-Za-z0-9_-]{1,130}$' OR
     item->>'status' NOT IN ('approved','requested','rejected','reversed') OR
     jsonb_typeof(item->'amountCents') IS DISTINCT FROM 'number' OR
     (item->>'amountCents')::numeric<=0 OR
     (item->>'amountCents')::numeric>2147483647 OR
     trunc((item->>'amountCents')::numeric)<>(item->>'amountCents')::numeric)
 THEN RAISE EXCEPTION 'MP_REFUND_FACTS_INVALID'; END IF;
 SELECT coalesce(sum((item->>'amountCents')::bigint),0) INTO refunded_sum
 FROM jsonb_array_elements(p_refunds) item WHERE item->>'status'='approved';
 IF refunded_sum>p_amount OR (p_outcome='partially_refunded'
    AND (refunded_sum<=0 OR refunded_sum>=p_amount))
    OR (p_outcome='refunded' AND refunded_sum<>p_amount)
    OR (p_outcome='paid' AND refunded_sum>0)
 THEN RAISE EXCEPTION 'MP_REFUND_TOTAL_INCONSISTENT'; END IF;
 FOR refund_item IN SELECT value FROM jsonb_array_elements(p_refunds) LOOP
   INSERT INTO public.storefront_refund_events(environment,merchant_id,store_id,order_id,
     provider_payment_id,provider_refund_id,amount_cents,provider_status)
   VALUES(p_environment,p_merchant_id,p_store_id,p_order_id,p_payment_id,
     refund_item->>'id',(refund_item->>'amountCents')::integer,refund_item->>'status')
   ON CONFLICT(provider,environment,merchant_id,provider_payment_id,provider_refund_id,provider_status)
     DO NOTHING;
   -- A provider refund ID cannot silently change amount/order on another fact.
   IF EXISTS(SELECT 1 FROM public.storefront_refund_events e
     WHERE e.environment=p_environment AND e.merchant_id=p_merchant_id
       AND e.provider_payment_id=p_payment_id AND e.provider_refund_id=refund_item->>'id'
       AND (e.store_id,e.order_id,e.amount_cents) IS DISTINCT FROM
         (p_store_id,p_order_id,(refund_item->>'amountCents')::integer))
   THEN RAISE EXCEPTION 'MP_REFUND_FACT_COLLISION'; END IF;
 END LOOP;

 INSERT INTO public.storefront_mp_observations(job_id,environment,merchant_id,payment_id,
   order_id,provider_updated_at,outcome,amount_cents,event_key)
 VALUES(p_job,p_environment,p_merchant_id,p_payment_id,p_order_id,
   p_provider_updated_at,p_outcome,p_amount,p_event_key)
 ON CONFLICT(environment,merchant_id,payment_id,provider_updated_at,outcome) DO NOTHING;

 is_extra:=(previous.disposition IN ('extra_payment','extra_refunded')) OR
   (p_outcome IN ('paid','partially_refunded','refunded','disputed') AND
      o.payment_reference IS NOT NULL AND o.payment_reference<>p_payment_id);
 INSERT INTO public.storefront_mp_payments(environment,merchant_id,payment_id,store_id,
   order_id,amount_cents,provider_status,disposition,provider_updated_at)
 VALUES(p_environment,p_merchant_id,p_payment_id,p_store_id,p_order_id,p_amount,p_outcome,
   CASE WHEN is_extra AND p_outcome='refunded' THEN 'extra_refunded'
        WHEN is_extra THEN 'extra_payment' ELSE 'applied' END,
   p_provider_updated_at)
 ON CONFLICT(environment,merchant_id,payment_id) DO UPDATE
 SET provider_status=EXCLUDED.provider_status,
     provider_updated_at=EXCLUDED.provider_updated_at,
     last_seen_at=t,
     disposition=CASE WHEN public.storefront_mp_payments.disposition='extra_refunded'
        THEN 'extra_refunded' ELSE EXCLUDED.disposition END;

 IF is_extra THEN
   result:=CASE WHEN p_outcome='refunded' THEN 'extra_payment_refunded'
     ELSE 'extra_payment_needs_review' END;
 ELSIF p_outcome='partially_refunded' THEN
   -- Refund confirmed, physical return NOT inferred.
   IF o.payment_status NOT IN ('paid','partially_refunded','disputed','refunded')
     AND o.payment_reference IS NULL THEN
     PERFORM public.record_storefront_payment(p_store_id,p_order_id,p_payment_id,
       p_amount,'paid',p_event_key||':capture');
   END IF;
   UPDATE public.orders SET payment_status='partially_refunded'
     WHERE store_id=p_store_id AND id=p_order_id;
   result:='partial_refund_recorded';
 ELSIF p_outcome='paid' AND o.payment_status='partially_refunded' THEN
   UPDATE public.orders SET payment_status='paid'
     WHERE id=p_order_id AND store_id=p_store_id;
   result:='partial_refund_reversed_by_provider';
 ELSIF p_outcome='paid' AND o.payment_status='disputed' THEN
   -- A provider-fresh favorable dispute resolution is a deliberate
   -- financial recovery, but never re-dispatch or silently re-debit stock.
   UPDATE public.orders SET payment_status='paid',
     fulfillment_status=CASE WHEN fulfillment_status IN ('shipped','delivered')
       THEN fulfillment_status ELSE 'blocked' END
   WHERE id=p_order_id AND store_id=p_store_id;
   result:='dispute_resolved_review_shipping';
 ELSE
   result:=public.record_storefront_payment(p_store_id,p_order_id,p_payment_id,
     p_amount,p_outcome,p_event_key);
 END IF;
 IF result='paid_needs_review' THEN
   -- Financial receipt always remains recorded; stock shortage only blocks dispatch.
   UPDATE public.orders SET fulfillment_status='blocked'
    WHERE id=p_order_id AND store_id=p_store_id;
 END IF;
 IF p_outcome='pending' THEN
   UPDATE public.storefront_mp_inbox SET state='retry',lease_token=NULL,
     lease_until=NULL,next_attempt_at=t+interval '5 minutes',last_reason='PAYMENT_PENDING'
   WHERE id=p_job;
 ELSE
   UPDATE public.storefront_mp_inbox SET state='done',lease_token=NULL,
     lease_until=NULL,finished_at=t,last_reason=NULL WHERE id=p_job;
 END IF;
 RETURN result;
END $$;

-- RPC contracts are private; service_role performs every economic operation.
REVOKE ALL ON FUNCTION public.storefront_mp_enqueue(text,text,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.storefront_mp_claim(integer) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.storefront_mp_finish(bigint,uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.storefront_mp_apply_verified(bigint,uuid,text,text,text,uuid,uuid,integer,timestamptz,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_mp_enqueue(text,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.storefront_mp_claim(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.storefront_mp_finish(bigint,uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.storefront_mp_apply_verified(bigint,uuid,text,text,text,uuid,uuid,integer,timestamptz,text,text,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.storefront_mp_record_unmatched(
 p_job bigint,p_lease uuid,p_environment text,p_merchant_id text,p_payment_id text,
 p_store_id uuid,p_order_id uuid,p_amount integer,
 p_status text,p_reason text
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE j public.storefront_mp_inbox%rowtype;
BEGIN
 SELECT * INTO j FROM public.storefront_mp_inbox
  WHERE id=p_job AND state='processing' AND lease_token=p_lease
    AND lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF j.lease_until<=clock_timestamp() OR
   (j.environment,j.merchant_id,j.payment_id) IS DISTINCT FROM
   (p_environment,p_merchant_id,p_payment_id) THEN RETURN false; END IF;
 IF p_reason NOT IN ('unbound_payment','payment_not_in_order') OR
    p_amount IS NULL OR p_amount<=0 OR
    p_payment_id !~ '^[0-9]{1,24}$' OR
    NOT EXISTS (SELECT 1 FROM public.orders
       WHERE id=p_order_id AND store_id=p_store_id AND channel='online')
 THEN RAISE EXCEPTION 'MP_UNMATCHED_INVALID'; END IF;
 INSERT INTO public.storefront_mp_unmatched(environment,merchant_id,payment_id,
   store_id,order_id,amount_cents,provider_status,reason)
 VALUES(p_environment,p_merchant_id,p_payment_id,p_store_id,p_order_id,
   p_amount,p_status,p_reason)
 ON CONFLICT(environment,merchant_id,payment_id) DO NOTHING;
 IF NOT EXISTS(SELECT 1 FROM public.storefront_mp_unmatched
   WHERE environment=p_environment AND merchant_id=p_merchant_id
     AND payment_id=p_payment_id AND store_id=p_store_id AND order_id=p_order_id)
 THEN RAISE EXCEPTION 'MP_UNMATCHED_COLLISION'; END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.storefront_mp_record_unmatched(bigint,uuid,text,text,text,uuid,uuid,integer,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_mp_record_unmatched(bigint,uuid,text,text,text,uuid,uuid,integer,text,text) TO service_role;

-- Must atomically bind provider-verified payment to ONE order, even if its
-- Pix display is unavailable after approval. Do not fake QR data.
CREATE OR REPLACE FUNCTION public.storefront_mp_bind_payment(
 p_job bigint,p_lease uuid,p_store_id uuid,p_order_id uuid,p_payment_id text,p_mode text
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE a public.storefront_payment_attempts%rowtype;
 j public.storefront_mp_inbox%rowtype;
 linked public.storefront_mp_verified_links%rowtype;
BEGIN
 SELECT * INTO j FROM public.storefront_mp_inbox
 WHERE id=p_job AND state='processing' AND lease_token=p_lease
   AND lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF j.lease_until<=clock_timestamp() OR j.payment_id<>p_payment_id THEN RETURN false; END IF;
 SELECT * INTO a FROM public.storefront_payment_attempts
 WHERE order_id=p_order_id AND store_id=p_store_id FOR UPDATE;
 IF NOT FOUND OR p_payment_id !~ '^[0-9]{1,24}$' OR
    p_mode NOT IN ('pix','card','pro') OR a.payment_mode<>p_mode
    OR a.merchant_user_id IS DISTINCT FROM j.merchant_id
    OR a.provider_environment IS DISTINCT FROM j.environment THEN RETURN false; END IF;
 IF p_mode='pro' AND a.preference_id IS NULL THEN RETURN false; END IF;
 IF p_mode IN ('pix','card') AND a.creation_started_at IS NULL THEN RETURN false; END IF;
 IF (p_mode='pix' AND a.pix_payment_id IS NOT NULL AND a.pix_payment_id<>p_payment_id)
    OR (p_mode='card' AND a.card_payment_id IS NOT NULL AND a.card_payment_id<>p_payment_id)
 THEN RETURN false; END IF;
 INSERT INTO public.storefront_mp_verified_links(
   environment,merchant_id,payment_id,store_id,order_id,mode)
 VALUES(j.environment,j.merchant_id,p_payment_id,p_store_id,p_order_id,p_mode)
 ON CONFLICT DO NOTHING;
 SELECT * INTO linked FROM public.storefront_mp_verified_links
 WHERE environment=j.environment AND merchant_id=j.merchant_id
   AND payment_id=p_payment_id;
 RETURN found AND linked.store_id=p_store_id AND linked.order_id=p_order_id
   AND linked.mode=p_mode;
END $$;
REVOKE ALL ON FUNCTION public.storefront_mp_bind_payment(bigint,uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_mp_bind_payment(bigint,uuid,uuid,uuid,text,text) TO service_role;

-- Fence the reservation of a recovered preference as strictly as the economic apply.
-- External provider search runs outside transaction; only this short CAS writes.
CREATE OR REPLACE FUNCTION public.storefront_mp_bind_preference(
 p_job bigint,p_lease uuid,p_store uuid,p_order uuid,p_merchant text,
 p_preference text,p_checkout_url text
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE j public.storefront_mp_inbox%rowtype;
 updated integer; current_id text;
BEGIN
 SELECT * INTO j FROM public.storefront_mp_inbox WHERE id=p_job
   AND state='processing' AND lease_token=p_lease
   AND lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF j.lease_until<=clock_timestamp() OR j.merchant_id IS DISTINCT FROM p_merchant
    OR p_preference IS NULL OR length(p_preference) NOT BETWEEN 1 AND 200
    OR p_checkout_url IS NULL OR length(p_checkout_url)>2048
    OR p_checkout_url !~ '^https://' THEN RETURN false; END IF;
 UPDATE public.storefront_payment_attempts a SET
   preference_id=p_preference,checkout_url=p_checkout_url
 WHERE a.store_id=p_store AND a.order_id=p_order AND a.payment_mode='pro'
   AND a.merchant_user_id=p_merchant AND a.provider_environment=j.environment
   AND a.preference_id IS NULL;
 GET DIAGNOSTICS updated=ROW_COUNT;
 IF updated=1 THEN RETURN true; END IF;
 SELECT preference_id INTO current_id FROM public.storefront_payment_attempts
 WHERE store_id=p_store AND order_id=p_order AND payment_mode='pro'
   AND merchant_user_id=p_merchant AND provider_environment=j.environment;
 RETURN current_id IS NOT DISTINCT FROM p_preference;
END $$;
REVOKE ALL ON FUNCTION public.storefront_mp_bind_preference(bigint,uuid,uuid,uuid,text,text,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_mp_bind_preference(bigint,uuid,uuid,uuid,text,text,text)
  TO service_role;

-- Before approval: reconcile existing rows without account snapshot manually.
-- Do not automatically backfill historic attempts from a newer OAuth connection.
-- Test claim locks, duplicate delivery, cross-store payment ID, extra payment,
-- token revocation, and service_role-only access in isolated real Postgres.
