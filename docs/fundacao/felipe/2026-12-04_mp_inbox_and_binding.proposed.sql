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

CREATE TABLE public.storefront_mp_inbox (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 provider text NOT NULL DEFAULT 'mercadopago' CHECK (provider = 'mercadopago'),
 environment text NOT NULL CHECK (environment IN ('sandbox','production')),
 merchant_id text NOT NULL CHECK (merchant_id ~ '^[0-9]{1,24}$'),
 payment_id text NOT NULL CHECK (payment_id ~ '^[0-9]{1,24}$'),
 delivery_hash text NOT NULL CHECK (delivery_hash ~ '^[0-9a-f]{64}$'),
 state text NOT NULL DEFAULT 'queued'
   CHECK (state IN ('queued','processing','retry','waiting_authorization','quarantined','done')),
 attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 1000),
 received_at timestamptz NOT NULL DEFAULT now(),
 next_attempt_at timestamptz NOT NULL DEFAULT now(),
 lease_until timestamptz,
 lease_token uuid,
 last_reason text,
 UNIQUE(environment, merchant_id, delivery_hash)
);
CREATE INDEX storefront_mp_inbox_due ON public.storefront_mp_inbox
(next_attempt_at,id) WHERE state IN ('queued','retry','processing','waiting_authorization');
ALTER TABLE public.storefront_mp_inbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storefront_mp_inbox FROM PUBLIC, anon, authenticated;

CREATE TABLE public.storefront_mp_payments (
 environment text NOT NULL CHECK (environment IN ('sandbox','production')),
 merchant_id text NOT NULL CHECK (merchant_id ~ '^[0-9]{1,24}$'),
 payment_id text NOT NULL CHECK (payment_id ~ '^[0-9]{1,24}$'),
 store_id uuid NOT NULL REFERENCES public.stores(id),
 order_id uuid NOT NULL,
 amount_cents integer NOT NULL CHECK(amount_cents>0),
 provider_status text NOT NULL,
 disposition text NOT NULL CHECK(disposition IN ('applied','extra_payment','extra_refunded','review')),
 last_seen_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(environment,merchant_id,payment_id),
 FOREIGN KEY (store_id,order_id) REFERENCES public.orders(store_id,id)
);
CREATE INDEX storefront_mp_payments_order ON public.storefront_mp_payments(store_id,order_id);
CREATE TABLE public.storefront_mp_verified_links (
 environment text NOT NULL CHECK (environment IN ('sandbox','production')),
 merchant_id text NOT NULL CHECK (merchant_id ~ '^[0-9]{1,24}
REVOKE ALL ON public.storefront_mp_payments FROM PUBLIC, anon, authenticated;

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
   IF TG_OP='UPDATE' AND (OLD.provider_user_id,OLD.environment)
     IS DISTINCT FROM (NEW.provider_user_id,NEW.environment) THEN
       UPDATE public.storefront_mp_accounts SET disconnected_at=now()
        WHERE store_id=OLD.store_id AND environment=OLD.environment
          AND merchant_id=OLD.provider_user_id;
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
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF p_limit IS NULL OR p_limit<1 OR p_limit>25 THEN RAISE EXCEPTION 'Lote inválido'; END IF;
 RETURN QUERY WITH selected AS (
   SELECT id FROM public.storefront_mp_inbox
   WHERE (state IN ('queued','retry','waiting_authorization') AND next_attempt_at<=now())
      OR (state='processing' AND lease_until<now())
   ORDER BY next_attempt_at,id
   FOR UPDATE SKIP LOCKED LIMIT p_limit
 ) UPDATE public.storefront_mp_inbox n
 SET state='processing',attempts=n.attempts+1,lease_until=now()+interval '90 seconds',
     lease_token=gen_random_uuid(),
     last_reason=NULL
 FROM selected WHERE n.id=selected.id RETURNING n.*;
END $$;

CREATE OR REPLACE FUNCTION public.storefront_mp_finish(
 p_id bigint,p_token uuid,p_state text,p_reason text DEFAULT NULL
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE changed bigint;
BEGIN
 IF p_state NOT IN ('done','retry','quarantined','waiting_authorization') THEN
   RAISE EXCEPTION 'Estado inválido';
 END IF;
 UPDATE public.storefront_mp_inbox SET state=p_state,
    lease_until=NULL,lease_token=NULL,
    next_attempt_at=CASE WHEN p_state='retry'
      THEN now()+(LEAST(3600,CAST(POWER(2,LEAST(attempts,10)) AS integer))||' seconds')::interval
      WHEN p_state='waiting_authorization' THEN now()+interval '6 hours'
      ELSE next_attempt_at END,
    last_reason=left(coalesce(p_reason,''),120)
 WHERE id=p_id AND state='processing' AND lease_token=p_token;
 GET DIAGNOSTICS changed=ROW_COUNT;
 RETURN changed=1;
END $$;

-- Atomic economic effect: the same payment cannot be bound to two orders;
-- a second REAL paid payment is recorded as extra_payment rather than lost.
-- Must be called only AFTER remote proof (merchant order / unique MP recovery).
CREATE OR REPLACE FUNCTION public.storefront_mp_apply_verified(
 p_environment text,p_merchant_id text,p_payment_id text,
 p_store_id uuid,p_order_id uuid,p_amount integer,p_outcome text,p_event_key text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE o public.orders%rowtype; a public.storefront_payment_attempts%rowtype;
 existing public.storefront_mp_payments%rowtype;
 recorded text; is_extra boolean;
BEGIN
 SELECT * INTO o FROM public.orders WHERE id=p_order_id AND store_id=p_store_id
 AND channel='online' FOR UPDATE;
 IF NOT FOUND OR o.total_cents<>p_amount THEN RAISE EXCEPTION 'Pedido divergente'; END IF;
 SELECT * INTO a FROM public.storefront_payment_attempts
 WHERE order_id=p_order_id AND store_id=p_store_id FOR UPDATE;
 IF NOT FOUND OR a.merchant_user_id IS DISTINCT FROM p_merchant_id OR
   a.provider_environment IS DISTINCT FROM p_environment
 THEN RAISE EXCEPTION 'Conta recebedora histórica divergente'; END IF;
 IF p_payment_id !~ '^[0-9]{1,24}$' OR p_outcome NOT IN
   ('pending','paid','failed','refunded','disputed') THEN RAISE EXCEPTION 'Pagamento inválido'; END IF;
 IF a.payment_mode='pro' AND a.preference_id IS NULL THEN
   RAISE EXCEPTION 'Preferência ainda não comprovada'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.storefront_mp_verified_links l
     WHERE l.environment=p_environment AND l.merchant_id=p_merchant_id
       AND l.payment_id=p_payment_id AND l.store_id=p_store_id
       AND l.order_id=p_order_id AND l.mode=a.payment_mode) THEN
   RAISE EXCEPTION 'Vínculo externo não comprovado'; END IF;
 SELECT * INTO existing FROM public.storefront_mp_payments
 WHERE environment=p_environment AND merchant_id=p_merchant_id
 AND payment_id=p_payment_id FOR UPDATE;
 IF FOUND AND (existing.store_id<>p_store_id OR existing.order_id<>p_order_id) THEN
   RAISE EXCEPTION 'Pagamento pertence a outro pedido'; END IF;
 is_extra:=(existing.disposition IN ('extra_payment','extra_refunded')) OR
   (p_outcome IN ('paid','refunded','disputed') AND
     o.payment_status IN ('paid','refunded','disputed') AND
     o.payment_reference IS DISTINCT FROM p_payment_id);
 INSERT INTO public.storefront_mp_payments(environment,merchant_id,payment_id,
     store_id,order_id,amount_cents,provider_status,disposition)
 VALUES(p_environment,p_merchant_id,p_payment_id,p_store_id,p_order_id,
     p_amount,p_outcome,CASE WHEN is_extra AND p_outcome='refunded' THEN 'extra_refunded'
       WHEN is_extra THEN 'extra_payment' ELSE 'applied' END)
 ON CONFLICT(environment,merchant_id,payment_id) DO UPDATE
 SET provider_status=EXCLUDED.provider_status,
     last_seen_at=now(),
     disposition=CASE WHEN public.storefront_mp_payments.disposition='extra_refunded'
       THEN 'extra_refunded'
       WHEN public.storefront_mp_payments.disposition='extra_payment' AND p_outcome<>'refunded'
       THEN 'extra_payment'
       ELSE EXCLUDED.disposition END;
 IF is_extra THEN
   IF p_outcome='refunded' THEN RETURN 'extra_payment_refunded'; END IF;
   RETURN 'extra_payment_needs_refund';
 END IF;
 recorded:=public.record_storefront_payment(p_store_id,p_order_id,p_payment_id,
     p_amount,p_outcome,p_event_key);
 RETURN recorded;
END $$;

-- These functions and tables are private even if the public schema is exposed.
REVOKE ALL ON FUNCTION public.storefront_mp_enqueue(text,text,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.storefront_mp_claim(integer) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.storefront_mp_finish(bigint,uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.storefront_mp_apply_verified(text,text,text,uuid,uuid,integer,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_mp_enqueue(text,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.storefront_mp_claim(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.storefront_mp_finish(bigint,uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.storefront_mp_apply_verified(text,text,text,uuid,uuid,integer,text,text) TO service_role;

-- Must atomically bind provider-verified payment to ONE order, even if its
-- Pix display is unavailable after approval. Do not fake QR data.
CREATE OR REPLACE FUNCTION public.storefront_mp_bind_payment(
 p_store_id uuid,p_order_id uuid,p_payment_id text,p_mode text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a public.storefront_payment_attempts%rowtype;
 existing public.storefront_mp_verified_links%rowtype;
BEGIN
 SELECT * INTO a FROM public.storefront_payment_attempts
 WHERE order_id=p_order_id AND store_id=p_store_id FOR UPDATE;
 IF NOT FOUND OR p_payment_id !~ '^[0-9]{1,24}$' OR
    p_mode NOT IN ('pix','card','pro') OR a.payment_mode<>p_mode OR
    a.merchant_user_id IS NULL OR a.provider_environment IS NULL THEN RETURN false; END IF;
 IF p_mode='pro' AND a.preference_id IS NULL THEN RETURN false; END IF;
 IF p_mode IN ('pix','card') AND a.creation_started_at IS NULL THEN RETURN false; END IF;
 IF (p_mode='pix' AND a.pix_payment_id IS NOT NULL AND a.pix_payment_id<>p_payment_id)
    OR (p_mode='card' AND a.card_payment_id IS NOT NULL AND a.card_payment_id<>p_payment_id)
 THEN RETURN false; END IF;
 INSERT INTO public.storefront_mp_verified_links(
   environment,merchant_id,payment_id,store_id,order_id,mode
 ) VALUES(a.provider_environment,a.merchant_user_id,p_payment_id,p_store_id,p_order_id,p_mode)
 ON CONFLICT DO NOTHING;
 SELECT * INTO existing FROM public.storefront_mp_verified_links
 WHERE environment=a.provider_environment AND merchant_id=a.merchant_user_id
   AND payment_id=p_payment_id;
 RETURN found AND existing.store_id=p_store_id AND existing.order_id=p_order_id
   AND existing.mode=p_mode;
END $$;
REVOKE ALL ON FUNCTION public.storefront_mp_bind_payment(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_mp_bind_payment(uuid,uuid,text,text) TO service_role;

-- Before approval: reconcile existing rows without account snapshot manually.
-- Do not automatically backfill historic attempts from a newer OAuth connection.
-- Test claim locks, duplicate delivery, cross-store payment ID, extra payment,
-- token revocation, and service_role-only access in isolated real Postgres.
),
 payment_id text NOT NULL CHECK (payment_id ~ '^[0-9]{1,24}
REVOKE ALL ON public.storefront_mp_payments FROM PUBLIC, anon, authenticated;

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
   IF TG_OP='UPDATE' AND (OLD.provider_user_id,OLD.environment)
     IS DISTINCT FROM (NEW.provider_user_id,NEW.environment) THEN
       UPDATE public.storefront_mp_accounts SET disconnected_at=now()
        WHERE store_id=OLD.store_id AND environment=OLD.environment
          AND merchant_id=OLD.provider_user_id;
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
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF p_limit IS NULL OR p_limit<1 OR p_limit>25 THEN RAISE EXCEPTION 'Lote inválido'; END IF;
 RETURN QUERY WITH selected AS (
   SELECT id FROM public.storefront_mp_inbox
   WHERE (state IN ('queued','retry','waiting_authorization') AND next_attempt_at<=now())
      OR (state='processing' AND lease_until<now())
   ORDER BY next_attempt_at,id
   FOR UPDATE SKIP LOCKED LIMIT p_limit
 ) UPDATE public.storefront_mp_inbox n
 SET state='processing',attempts=n.attempts+1,lease_until=now()+interval '90 seconds',
     lease_token=gen_random_uuid(),
     last_reason=NULL
 FROM selected WHERE n.id=selected.id RETURNING n.*;
END $$;

CREATE OR REPLACE FUNCTION public.storefront_mp_finish(
 p_id bigint,p_token uuid,p_state text,p_reason text DEFAULT NULL
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE changed bigint;
BEGIN
 IF p_state NOT IN ('done','retry','quarantined','waiting_authorization') THEN
   RAISE EXCEPTION 'Estado inválido';
 END IF;
 UPDATE public.storefront_mp_inbox SET state=p_state,
    lease_until=NULL,lease_token=NULL,
    next_attempt_at=CASE WHEN p_state='retry'
      THEN now()+(LEAST(3600,CAST(POWER(2,LEAST(attempts,10)) AS integer))||' seconds')::interval
      WHEN p_state='waiting_authorization' THEN now()+interval '6 hours'
      ELSE next_attempt_at END,
    last_reason=left(coalesce(p_reason,''),120)
 WHERE id=p_id AND state='processing' AND lease_token=p_token;
 GET DIAGNOSTICS changed=ROW_COUNT;
 RETURN changed=1;
END $$;

-- Atomic economic effect: the same payment cannot be bound to two orders;
-- a second REAL paid payment is recorded as extra_payment rather than lost.
-- Must be called only AFTER remote proof (merchant order / unique MP recovery).
CREATE OR REPLACE FUNCTION public.storefront_mp_apply_verified(
 p_environment text,p_merchant_id text,p_payment_id text,
 p_store_id uuid,p_order_id uuid,p_amount integer,p_outcome text,p_event_key text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE o public.orders%rowtype; a public.storefront_payment_attempts%rowtype;
 existing public.storefront_mp_payments%rowtype;
 recorded text; is_extra boolean;
BEGIN
 SELECT * INTO o FROM public.orders WHERE id=p_order_id AND store_id=p_store_id
 AND channel='online' FOR UPDATE;
 IF NOT FOUND OR o.total_cents<>p_amount THEN RAISE EXCEPTION 'Pedido divergente'; END IF;
 SELECT * INTO a FROM public.storefront_payment_attempts
 WHERE order_id=p_order_id AND store_id=p_store_id FOR UPDATE;
 IF NOT FOUND OR a.merchant_user_id IS DISTINCT FROM p_merchant_id OR
   a.provider_environment IS DISTINCT FROM p_environment
 THEN RAISE EXCEPTION 'Conta recebedora histórica divergente'; END IF;
 IF p_payment_id !~ '^[0-9]{1,24}$' OR p_outcome NOT IN
   ('pending','paid','failed','refunded','disputed') THEN RAISE EXCEPTION 'Pagamento inválido'; END IF;
 IF a.payment_mode='pro' AND a.preference_id IS NULL THEN
   RAISE EXCEPTION 'Preferência ainda não comprovada'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.storefront_mp_verified_links l
     WHERE l.environment=p_environment AND l.merchant_id=p_merchant_id
       AND l.payment_id=p_payment_id AND l.store_id=p_store_id
       AND l.order_id=p_order_id AND l.mode=a.payment_mode) THEN
   RAISE EXCEPTION 'Vínculo externo não comprovado'; END IF;
 SELECT * INTO existing FROM public.storefront_mp_payments
 WHERE environment=p_environment AND merchant_id=p_merchant_id
 AND payment_id=p_payment_id FOR UPDATE;
 IF FOUND AND (existing.store_id<>p_store_id OR existing.order_id<>p_order_id) THEN
   RAISE EXCEPTION 'Pagamento pertence a outro pedido'; END IF;
 is_extra:=(existing.disposition IN ('extra_payment','extra_refunded')) OR
   (p_outcome IN ('paid','refunded','disputed') AND
     o.payment_status IN ('paid','refunded','disputed') AND
     o.payment_reference IS DISTINCT FROM p_payment_id);
 INSERT INTO public.storefront_mp_payments(environment,merchant_id,payment_id,
     store_id,order_id,amount_cents,provider_status,disposition)
 VALUES(p_environment,p_merchant_id,p_payment_id,p_store_id,p_order_id,
     p_amount,p_outcome,CASE WHEN is_extra AND p_outcome='refunded' THEN 'extra_refunded'
       WHEN is_extra THEN 'extra_payment' ELSE 'applied' END)
 ON CONFLICT(environment,merchant_id,payment_id) DO UPDATE
 SET provider_status=EXCLUDED.provider_status,
     last_seen_at=now(),
     disposition=CASE WHEN public.storefront_mp_payments.disposition='extra_refunded'
       THEN 'extra_refunded'
       WHEN public.storefront_mp_payments.disposition='extra_payment' AND p_outcome<>'refunded'
       THEN 'extra_payment'
       ELSE EXCLUDED.disposition END;
 IF is_extra THEN
   IF p_outcome='refunded' THEN RETURN 'extra_payment_refunded'; END IF;
   RETURN 'extra_payment_needs_refund';
 END IF;
 recorded:=public.record_storefront_payment(p_store_id,p_order_id,p_payment_id,
     p_amount,p_outcome,p_event_key);
 RETURN recorded;
END $$;

-- These functions and tables are private even if the public schema is exposed.
REVOKE ALL ON FUNCTION public.storefront_mp_enqueue(text,text,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.storefront_mp_claim(integer) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.storefront_mp_finish(bigint,uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.storefront_mp_apply_verified(text,text,text,uuid,uuid,integer,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_mp_enqueue(text,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.storefront_mp_claim(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.storefront_mp_finish(bigint,uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.storefront_mp_apply_verified(text,text,text,uuid,uuid,integer,text,text) TO service_role;

-- Must atomically bind provider-verified payment to ONE order, even if its
-- Pix display is unavailable after approval. Do not fake QR data.
CREATE OR REPLACE FUNCTION public.storefront_mp_bind_payment(
 p_store_id uuid,p_order_id uuid,p_payment_id text,p_mode text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a public.storefront_payment_attempts%rowtype;
 existing public.storefront_mp_verified_links%rowtype;
BEGIN
 SELECT * INTO a FROM public.storefront_payment_attempts
 WHERE order_id=p_order_id AND store_id=p_store_id FOR UPDATE;
 IF NOT FOUND OR p_payment_id !~ '^[0-9]{1,24}$' OR
    p_mode NOT IN ('pix','card','pro') OR a.payment_mode<>p_mode OR
    a.merchant_user_id IS NULL OR a.provider_environment IS NULL THEN RETURN false; END IF;
 IF p_mode='pro' AND a.preference_id IS NULL THEN RETURN false; END IF;
 IF p_mode IN ('pix','card') AND a.creation_started_at IS NULL THEN RETURN false; END IF;
 IF (p_mode='pix' AND a.pix_payment_id IS NOT NULL AND a.pix_payment_id<>p_payment_id)
    OR (p_mode='card' AND a.card_payment_id IS NOT NULL AND a.card_payment_id<>p_payment_id)
 THEN RETURN false; END IF;
 INSERT INTO public.storefront_mp_verified_links(
   environment,merchant_id,payment_id,store_id,order_id,mode
 ) VALUES(a.provider_environment,a.merchant_user_id,p_payment_id,p_store_id,p_order_id,p_mode)
 ON CONFLICT DO NOTHING;
 SELECT * INTO existing FROM public.storefront_mp_verified_links
 WHERE environment=a.provider_environment AND merchant_id=a.merchant_user_id
   AND payment_id=p_payment_id;
 RETURN found AND existing.store_id=p_store_id AND existing.order_id=p_order_id
   AND existing.mode=p_mode;
END $$;
REVOKE ALL ON FUNCTION public.storefront_mp_bind_payment(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_mp_bind_payment(uuid,uuid,text,text) TO service_role;

-- Before approval: reconcile existing rows without account snapshot manually.
-- Do not automatically backfill historic attempts from a newer OAuth connection.
-- Test claim locks, duplicate delivery, cross-store payment ID, extra payment,
-- token revocation, and service_role-only access in isolated real Postgres.
),
 store_id uuid NOT NULL,
 order_id uuid NOT NULL,
 mode text NOT NULL CHECK (mode IN ('pro','pix','card')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(environment,merchant_id,payment_id),
 FOREIGN KEY (store_id,order_id) REFERENCES public.orders(store_id,id)
);
ALTER TABLE public.storefront_mp_verified_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storefront_mp_verified_links FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.storefront_mp_verified_links TO service_role;

ALTER TABLE public.storefront_mp_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storefront_mp_payments FROM PUBLIC, anon, authenticated;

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
   IF TG_OP='UPDATE' AND (OLD.provider_user_id,OLD.environment)
     IS DISTINCT FROM (NEW.provider_user_id,NEW.environment) THEN
       UPDATE public.storefront_mp_accounts SET disconnected_at=now()
        WHERE store_id=OLD.store_id AND environment=OLD.environment
          AND merchant_id=OLD.provider_user_id;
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
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF p_limit IS NULL OR p_limit<1 OR p_limit>25 THEN RAISE EXCEPTION 'Lote inválido'; END IF;
 RETURN QUERY WITH selected AS (
   SELECT id FROM public.storefront_mp_inbox
   WHERE (state IN ('queued','retry','waiting_authorization') AND next_attempt_at<=now())
      OR (state='processing' AND lease_until<now())
   ORDER BY next_attempt_at,id
   FOR UPDATE SKIP LOCKED LIMIT p_limit
 ) UPDATE public.storefront_mp_inbox n
 SET state='processing',attempts=n.attempts+1,lease_until=now()+interval '90 seconds',
     lease_token=gen_random_uuid(),
     last_reason=NULL
 FROM selected WHERE n.id=selected.id RETURNING n.*;
END $$;

CREATE OR REPLACE FUNCTION public.storefront_mp_finish(
 p_id bigint,p_token uuid,p_state text,p_reason text DEFAULT NULL
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE changed bigint;
BEGIN
 IF p_state NOT IN ('done','retry','quarantined','waiting_authorization') THEN
   RAISE EXCEPTION 'Estado inválido';
 END IF;
 UPDATE public.storefront_mp_inbox SET state=p_state,
    lease_until=NULL,lease_token=NULL,
    next_attempt_at=CASE WHEN p_state='retry'
      THEN now()+(LEAST(3600,CAST(POWER(2,LEAST(attempts,10)) AS integer))||' seconds')::interval
      WHEN p_state='waiting_authorization' THEN now()+interval '6 hours'
      ELSE next_attempt_at END,
    last_reason=left(coalesce(p_reason,''),120)
 WHERE id=p_id AND state='processing' AND lease_token=p_token;
 GET DIAGNOSTICS changed=ROW_COUNT;
 RETURN changed=1;
END $$;

-- Atomic economic effect: the same payment cannot be bound to two orders;
-- a second REAL paid payment is recorded as extra_payment rather than lost.
-- Must be called only AFTER remote proof (merchant order / unique MP recovery).
CREATE OR REPLACE FUNCTION public.storefront_mp_apply_verified(
 p_environment text,p_merchant_id text,p_payment_id text,
 p_store_id uuid,p_order_id uuid,p_amount integer,p_outcome text,p_event_key text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE o public.orders%rowtype; a public.storefront_payment_attempts%rowtype;
 existing public.storefront_mp_payments%rowtype;
 recorded text; is_extra boolean;
BEGIN
 SELECT * INTO o FROM public.orders WHERE id=p_order_id AND store_id=p_store_id
 AND channel='online' FOR UPDATE;
 IF NOT FOUND OR o.total_cents<>p_amount THEN RAISE EXCEPTION 'Pedido divergente'; END IF;
 SELECT * INTO a FROM public.storefront_payment_attempts
 WHERE order_id=p_order_id AND store_id=p_store_id FOR UPDATE;
 IF NOT FOUND OR a.merchant_user_id IS DISTINCT FROM p_merchant_id OR
   a.provider_environment IS DISTINCT FROM p_environment
 THEN RAISE EXCEPTION 'Conta recebedora histórica divergente'; END IF;
 IF p_payment_id !~ '^[0-9]{1,24}$' OR p_outcome NOT IN
   ('pending','paid','failed','refunded','disputed') THEN RAISE EXCEPTION 'Pagamento inválido'; END IF;
 IF a.payment_mode='pro' AND a.preference_id IS NULL THEN
   RAISE EXCEPTION 'Preferência ainda não comprovada'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.storefront_mp_verified_links l
     WHERE l.environment=p_environment AND l.merchant_id=p_merchant_id
       AND l.payment_id=p_payment_id AND l.store_id=p_store_id
       AND l.order_id=p_order_id AND l.mode=a.payment_mode) THEN
   RAISE EXCEPTION 'Vínculo externo não comprovado'; END IF;
 SELECT * INTO existing FROM public.storefront_mp_payments
 WHERE environment=p_environment AND merchant_id=p_merchant_id
 AND payment_id=p_payment_id FOR UPDATE;
 IF FOUND AND (existing.store_id<>p_store_id OR existing.order_id<>p_order_id) THEN
   RAISE EXCEPTION 'Pagamento pertence a outro pedido'; END IF;
 is_extra:=(existing.disposition IN ('extra_payment','extra_refunded')) OR
   (p_outcome IN ('paid','refunded','disputed') AND
     o.payment_status IN ('paid','refunded','disputed') AND
     o.payment_reference IS DISTINCT FROM p_payment_id);
 INSERT INTO public.storefront_mp_payments(environment,merchant_id,payment_id,
     store_id,order_id,amount_cents,provider_status,disposition)
 VALUES(p_environment,p_merchant_id,p_payment_id,p_store_id,p_order_id,
     p_amount,p_outcome,CASE WHEN is_extra AND p_outcome='refunded' THEN 'extra_refunded'
       WHEN is_extra THEN 'extra_payment' ELSE 'applied' END)
 ON CONFLICT(environment,merchant_id,payment_id) DO UPDATE
 SET provider_status=EXCLUDED.provider_status,
     last_seen_at=now(),
     disposition=CASE WHEN public.storefront_mp_payments.disposition='extra_refunded'
       THEN 'extra_refunded'
       WHEN public.storefront_mp_payments.disposition='extra_payment' AND p_outcome<>'refunded'
       THEN 'extra_payment'
       ELSE EXCLUDED.disposition END;
 IF is_extra THEN
   IF p_outcome='refunded' THEN RETURN 'extra_payment_refunded'; END IF;
   RETURN 'extra_payment_needs_refund';
 END IF;
 recorded:=public.record_storefront_payment(p_store_id,p_order_id,p_payment_id,
     p_amount,p_outcome,p_event_key);
 RETURN recorded;
END $$;

-- These functions and tables are private even if the public schema is exposed.
REVOKE ALL ON FUNCTION public.storefront_mp_enqueue(text,text,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.storefront_mp_claim(integer) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.storefront_mp_finish(bigint,uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.storefront_mp_apply_verified(text,text,text,uuid,uuid,integer,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_mp_enqueue(text,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.storefront_mp_claim(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.storefront_mp_finish(bigint,uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.storefront_mp_apply_verified(text,text,text,uuid,uuid,integer,text,text) TO service_role;

-- Must atomically bind provider-verified payment to ONE order, even if its
-- Pix display is unavailable after approval. Do not fake QR data.
CREATE OR REPLACE FUNCTION public.storefront_mp_bind_payment(
 p_store_id uuid,p_order_id uuid,p_payment_id text,p_mode text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a public.storefront_payment_attempts%rowtype;
 existing public.storefront_mp_verified_links%rowtype;
BEGIN
 SELECT * INTO a FROM public.storefront_payment_attempts
 WHERE order_id=p_order_id AND store_id=p_store_id FOR UPDATE;
 IF NOT FOUND OR p_payment_id !~ '^[0-9]{1,24}$' OR
    p_mode NOT IN ('pix','card','pro') OR a.payment_mode<>p_mode OR
    a.merchant_user_id IS NULL OR a.provider_environment IS NULL THEN RETURN false; END IF;
 IF p_mode='pro' AND a.preference_id IS NULL THEN RETURN false; END IF;
 IF p_mode IN ('pix','card') AND a.creation_started_at IS NULL THEN RETURN false; END IF;
 IF (p_mode='pix' AND a.pix_payment_id IS NOT NULL AND a.pix_payment_id<>p_payment_id)
    OR (p_mode='card' AND a.card_payment_id IS NOT NULL AND a.card_payment_id<>p_payment_id)
 THEN RETURN false; END IF;
 INSERT INTO public.storefront_mp_verified_links(
   environment,merchant_id,payment_id,store_id,order_id,mode
 ) VALUES(a.provider_environment,a.merchant_user_id,p_payment_id,p_store_id,p_order_id,p_mode)
 ON CONFLICT DO NOTHING;
 SELECT * INTO existing FROM public.storefront_mp_verified_links
 WHERE environment=a.provider_environment AND merchant_id=a.merchant_user_id
   AND payment_id=p_payment_id;
 RETURN found AND existing.store_id=p_store_id AND existing.order_id=p_order_id
   AND existing.mode=p_mode;
END $$;
REVOKE ALL ON FUNCTION public.storefront_mp_bind_payment(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_mp_bind_payment(uuid,uuid,text,text) TO service_role;

-- Before approval: reconcile existing rows without account snapshot manually.
-- Do not automatically backfill historic attempts from a newer OAuth connection.
-- Test claim locks, duplicate delivery, cross-store payment ID, extra payment,
-- token revocation, and service_role-only access in isolated real Postgres.
