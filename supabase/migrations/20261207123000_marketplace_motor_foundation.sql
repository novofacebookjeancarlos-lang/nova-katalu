-- M1: schema only; no jobs, connections, offers, flags or production writes.
-- Apply atomically through the migration runner. CHECK replacement is metadata-only.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE public.commerce_connections
  ADD CONSTRAINT commerce_connections_provider_marketplace_check
  CHECK (provider IN ('mercadopago','melhorenvio','mercado_livre','shopee','tiktok_shop'));
ALTER TABLE public.commerce_oauth_attempts
  ADD CONSTRAINT commerce_oauth_attempts_provider_marketplace_check
  CHECK (provider IN ('mercadopago','melhorenvio','mercado_livre','shopee','tiktok_shop'));
ALTER TABLE public.commerce_connections DROP CONSTRAINT commerce_connections_provider_check;
ALTER TABLE public.commerce_oauth_attempts DROP CONSTRAINT commerce_oauth_attempts_provider_check;

-- One external seller identity must never route events to two tenants.
CREATE UNIQUE INDEX commerce_connections_marketplace_account_key
 ON public.commerce_connections(provider,environment,provider_user_id)
 WHERE provider IN ('mercado_livre','shopee','tiktok_shop') AND provider_user_id IS NOT NULL;

-- Existing registry is the authority; no new cooldown table.
ALTER TABLE public.commerce_channels
 ADD COLUMN marketplace_sandbox_retry_at timestamptz,
 ADD COLUMN marketplace_production_retry_at timestamptz;
-- No additional registry write grant in M1. M2 must implement a narrowly scoped RPC.

CREATE TABLE public.marketplace_listings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid NOT NULL REFERENCES public.stores(id),
 channel text NOT NULL REFERENCES public.commerce_channels(code)
   CHECK(channel IN ('mercado_livre','shopee','tiktok_shop')),
 environment text NOT NULL DEFAULT 'sandbox' CHECK(environment IN ('sandbox','production')),
 channel_account_id text NOT NULL CHECK(length(trim(channel_account_id)) BETWEEN 1 AND 200),
 variant_id uuid NOT NULL,
 external_listing_id text NOT NULL CHECK(length(trim(external_listing_id)) BETWEEN 1 AND 200),
 -- Empty means provider has no separate external variant ID, never an inferred SKU.
 external_variant_id text NOT NULL DEFAULT '' CHECK(length(external_variant_id)<=200),
 external_product_id text CHECK(external_product_id IS NULL OR length(trim(external_product_id)) BETWEEN 1 AND 200),
 status text NOT NULL DEFAULT 'unverified'
   CHECK(status IN ('unverified','pending','active','paused','closed','rejected','needs_review')),
 safety_margin integer NOT NULL DEFAULT 0 CHECK(safety_margin>=0),
 last_error_code text CHECK(last_error_code IS NULL OR last_error_code ~ '^[A-Z0-9_]{1,80}$'),
 last_payload_hash text CHECK(last_payload_hash IS NULL OR last_payload_hash ~ '^[0-9a-f]{64}$'),
 version bigint NOT NULL DEFAULT 1 CHECK(version>0),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(store_id,variant_id) REFERENCES public.variants(store_id,id),
 UNIQUE(store_id,channel,environment,channel_account_id,external_listing_id,external_variant_id)
);
CREATE INDEX marketplace_listings_variant ON public.marketplace_listings(store_id,variant_id,channel);
ALTER TABLE public.marketplace_listings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketplace_listings FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.marketplace_listings TO service_role;

-- A webhook is a durable job (inbox); do not create a separate copy.
-- No raw webhook body, credentials, buyer data, URL or provider response.
CREATE TABLE public.marketplace_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid NOT NULL REFERENCES public.stores(id),
 channel text NOT NULL REFERENCES public.commerce_channels(code)
   CHECK(channel IN ('mercado_livre','shopee','tiktok_shop')),
 environment text NOT NULL DEFAULT 'sandbox' CHECK(environment IN ('sandbox','production')),
 channel_account_id text NOT NULL CHECK(length(trim(channel_account_id)) BETWEEN 1 AND 200),
 kind text NOT NULL CHECK(kind IN ('webhook','publish','update','pause','close','stock','price','orders','reconcile')),
 job_key text NOT NULL CHECK(length(trim(job_key)) BETWEEN 1 AND 200),
 resource_key text NOT NULL CHECK(length(trim(resource_key)) BETWEEN 1 AND 300),
 desired_version bigint CHECK(desired_version IS NULL OR desired_version>0),
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','processing','retry','done','quarantined')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 12),
 next_attempt_at timestamptz NOT NULL DEFAULT now(),
 lease_id uuid,
 lease_until timestamptz,
 last_error_code text CHECK(last_error_code IS NULL OR last_error_code ~ '^[A-Z0-9_]{1,80}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 finished_at timestamptz,
 UNIQUE(store_id,channel,environment,channel_account_id,kind,job_key),
 CHECK((state='processing' AND lease_id IS NOT NULL AND lease_until IS NOT NULL AND attempts>0)
    OR (state<>'processing' AND lease_id IS NULL AND lease_until IS NULL)),
 CHECK((state IN ('done','quarantined') AND finished_at IS NOT NULL)
    OR (state NOT IN ('done','quarantined') AND finished_at IS NULL))
);
CREATE INDEX marketplace_jobs_ready ON public.marketplace_jobs(channel,environment,next_attempt_at,id)
 WHERE state IN ('queued','retry');
CREATE INDEX marketplace_jobs_leases ON public.marketplace_jobs(channel,environment,lease_until,id)
 WHERE state='processing';
CREATE INDEX marketplace_jobs_store ON public.marketplace_jobs(store_id,channel,environment,channel_account_id);
ALTER TABLE public.marketplace_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketplace_jobs FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.marketplace_jobs TO service_role;
COMMENT ON TABLE public.marketplace_jobs IS 'M1 storage only. M2 must validate connection and rights, fence leases, deduplicate authenticated events, enforce cooldown and reconcile ambiguous writes before any provider effect.';
