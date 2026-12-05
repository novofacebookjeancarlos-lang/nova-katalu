-- Adão: one authoritative commercial model over the already-installed M09 schema.
-- REVIEW-ONLY. Eva owns official migration consolidation; never apply to hosted Supabase here.
-- Requires empty commercial quotes/operations/contracts of the NEW platform; fail closed otherwise.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='45s';
DO $preflight$
BEGIN
 IF EXISTS(SELECT 1 FROM public.subscriptions s WHERE s.kind<>'plan'
   AND (s.provider_id IS NOT NULL OR s.paid_until IS NOT NULL
     OR EXISTS(SELECT 1 FROM public.billing_charges c WHERE c.entitlement_id=s.id)))
 THEN RAISE EXCEPTION 'LEGACY_ADDON_FINANCIAL_CONTRACTS_REQUIRE_MANUAL_REVIEW';END IF;
 IF EXISTS(SELECT 1 FROM commercial_private.operations)
  OR EXISTS(SELECT 1 FROM commercial_private.quotes)
 THEN RAISE EXCEPTION 'EXISTING_COMMERCIAL_OPERATIONS_REQUIRE_MANUAL_REVIEW';END IF;
END $preflight$;
-- Existing financial facts (billing_private.observations, commercial_private.coverage/
-- financial_observations) stay Roberto-owned and append-only. They are NOT reset.

-- One stable identity per sellable resource; immutable prices remain in offers,
-- the only pricing table. Definitions without a price are not sellable.
CREATE TABLE commercial_private.offer_definitions(
 code text PRIMARY KEY CHECK(code ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$' AND length(code)<=80),
 display_name text NOT NULL CHECK(length(trim(display_name)) BETWEEN 2 AND 140),
 kind text NOT NULL CHECK(kind IN ('base','expansion','addon','consumption')),
 sales_mode text NOT NULL CHECK(sales_mode IN ('catalog','storefront','any')),
 product_units integer NOT NULL DEFAULT 0 CHECK(product_units BETWEEN 0 AND 100000),
 photo_units integer NOT NULL DEFAULT 0 CHECK(photo_units BETWEEN 0 AND 100),
 service_key text CHECK(service_key IS NULL OR service_key ~ '^[a-z][a-z0-9_]*$'),
 dependencies text[] NOT NULL DEFAULT '{}',
 max_item_quantity integer NOT NULL DEFAULT 1 CHECK(max_item_quantity BETWEEN 1 AND 1000),
 private_store_id uuid REFERENCES public.stores(id),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','available','paused','archived')),
 edited_by uuid REFERENCES auth.users(id),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(
  (kind='base' AND sales_mode<>'any' AND product_units>0 AND photo_units>0
    AND service_key IS NULL AND max_item_quantity=1)
  OR (kind='expansion' AND sales_mode='any' AND num_nonnulls(
   nullif(product_units,0),nullif(photo_units,0))=1 AND service_key IS NULL)
  OR (kind='addon' AND service_key IS NOT NULL AND product_units=0 AND photo_units=0)
  OR (kind='consumption' AND product_units=0 AND photo_units=0)
 ),
 CHECK(NOT code=ANY(dependencies))
);
CREATE INDEX commercial_definition_private_idx ON commercial_private.offer_definitions(private_store_id)
 WHERE private_store_id IS NOT NULL;
ALTER TABLE commercial_private.offer_definitions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON commercial_private.offer_definitions FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON commercial_private.offer_definitions TO service_role;
-- Only immutable revisioned price rows may be selected by Control or quotes.
ALTER TABLE commercial_private.offers
 ADD CONSTRAINT commercial_offer_priced_revision_unique
 UNIQUE(id,service_code,price_version,unit_cents);
ALTER TABLE commercial_private.offers
 ADD CONSTRAINT commercial_offer_definition_fk
 FOREIGN KEY(service_code) REFERENCES commercial_private.offer_definitions(code);
ALTER TABLE commercial_private.quotes
 ADD COLUMN bundle_monthly_cents integer NOT NULL CHECK(bundle_monthly_cents>0 AND bundle_monthly_cents<=2147483647),
 ADD COLUMN bundle_hash text NOT NULL CHECK(bundle_hash ~ '^[a-f0-9]{64}$'),
 ADD COLUMN bundle_mode text NOT NULL CHECK(bundle_mode IN ('catalog','storefront'));
-- The existing header unit_cents / total_cents represents the base line ONLY.
-- All prices and quantities in the accepted full basket are stored immutably here.
CREATE TABLE commercial_private.quote_items(
 quote_id uuid NOT NULL REFERENCES commercial_private.quotes(id) ON DELETE RESTRICT,
 offer_id uuid NOT NULL REFERENCES commercial_private.offers(id),
 offer_code text NOT NULL REFERENCES commercial_private.offer_definitions(code),
 price_version text NOT NULL,
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 1000),
 monthly_unit_cents integer NOT NULL CHECK(monthly_unit_cents>0),
 monthly_line_cents integer NOT NULL CHECK(monthly_line_cents>0),
 kind text NOT NULL CHECK(kind IN ('base','expansion','addon')),
 PRIMARY KEY(quote_id,offer_code),
 FOREIGN KEY(offer_id,offer_code,price_version,monthly_unit_cents)
  REFERENCES commercial_private.offers(id,service_code,price_version,unit_cents),
 CHECK(monthly_line_cents::bigint=quantity::bigint*monthly_unit_cents::bigint)
);
ALTER TABLE commercial_private.quote_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON commercial_private.quote_items FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON commercial_private.quote_items TO service_role;

-- One subscription_id = public.subscriptions.id for kind='plan'. Items are the
-- only active product/feature records; quote lines represent proposals, not rights.
CREATE TABLE commercial_private.subscription_items(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 subscription_id uuid NOT NULL,
 store_id uuid NOT NULL,
 offer_id uuid NOT NULL REFERENCES commercial_private.offers(id),
 offer_code text NOT NULL REFERENCES commercial_private.offer_definitions(code),
 price_version text NOT NULL,
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 1000),
 monthly_unit_cents integer NOT NULL CHECK(monthly_unit_cents>0),
 monthly_line_cents integer NOT NULL CHECK(monthly_line_cents>0),
 starts_on date NOT NULL,
 ends_on date,
 source_operation_id uuid NOT NULL REFERENCES commercial_private.operations(id),
 source_job_id bigint NOT NULL REFERENCES billing_private.observations(job_id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(subscription_id,store_id) REFERENCES public.subscriptions(id,store_id),
 FOREIGN KEY(offer_id,offer_code,price_version,monthly_unit_cents)
  REFERENCES commercial_private.offers(id,service_code,price_version,unit_cents),
 UNIQUE(subscription_id,offer_code,starts_on),
 CHECK(ends_on IS NULL OR starts_on<ends_on),
 CHECK(monthly_line_cents::bigint=quantity::bigint*monthly_unit_cents::bigint)
);
CREATE INDEX commercial_active_items ON commercial_private.subscription_items(
 subscription_id,starts_on,ends_on,offer_code);
ALTER TABLE commercial_private.subscription_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON commercial_private.subscription_items FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON commercial_private.subscription_items TO service_role;

-- Trial/courtesy is explicitly audited; it cannot forge a paid billing charge.
-- Limits derive from quote_items of the grant's immutable quote.
CREATE TABLE commercial_private.grants(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 subscription_id uuid NOT NULL,
 store_id uuid NOT NULL,
 quote_id uuid NOT NULL REFERENCES commercial_private.quotes(id),
 kind text NOT NULL CHECK(kind IN ('trial','courtesy','lifetime')),
 valid_from date NOT NULL,
 valid_until_exclusive date,
 granted_by uuid NOT NULL REFERENCES auth.users(id),
 audit_reference text NOT NULL CHECK(length(trim(audit_reference)) BETWEEN 8 AND 240),
 revoked_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(subscription_id,store_id) REFERENCES public.subscriptions(id,store_id),
 CHECK(valid_until_exclusive IS NULL OR valid_from<valid_until_exclusive),
 CHECK(kind='lifetime' OR valid_until_exclusive IS NOT NULL)
);
CREATE UNIQUE INDEX commercial_one_live_grant ON commercial_private.grants(store_id)
 WHERE revoked_at IS NULL;
ALTER TABLE commercial_private.grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON commercial_private.grants FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON commercial_private.grants TO service_role;

-- The operation already enforces unique quote/idempotency. Due date is optional
-- for initial contracting, and compulsory for changes on a paid subscription.
ALTER TABLE commercial_private.operations ADD COLUMN scheduled_for date;
CREATE UNIQUE INDEX commercial_one_pending_subscription_change
 ON commercial_private.operations(contract_id)
 WHERE contract_id IS NOT NULL AND state IN ('reserved','pending','reconciling');

-- Immutable snapshots can never be edited after issuance or acceptance.
CREATE FUNCTION commercial_private.immutable_quote_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 RAISE EXCEPTION 'COMMERCIAL_QUOTE_IMMUTABLE' USING ERRCODE='42501';
END $$;
REVOKE ALL ON FUNCTION commercial_private.immutable_quote_guard()
 FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER commercial_quote_immutable
 BEFORE UPDATE OR DELETE ON commercial_private.quotes
 FOR EACH ROW EXECUTE FUNCTION commercial_private.immutable_quote_guard();
CREATE TRIGGER commercial_quote_items_immutable
 BEFORE UPDATE OR DELETE ON commercial_private.quote_items
 FOR EACH ROW EXECUTE FUNCTION commercial_private.immutable_quote_guard();

INSERT INTO commercial_private.offer_definitions(
 code,display_name,kind,sales_mode,product_units,photo_units,service_key,
 dependencies,max_item_quantity,status)
VALUES
 ('plan.catalog.base','Catálogo','base','catalog',100,5,NULL,'{}',1,'available'),
 ('plan.storefront.base','Loja virtual','base','storefront',100,5,NULL,'{}',1,'available'),
 ('expansion.products.plus100','Pacote +100 produtos','expansion','any',100,0,NULL,'{}',100,'draft'),
 ('expansion.photos.plus5','Pacote +5 fotos por produto','expansion','any',0,5,NULL,'{}',20,'draft'),
 ('addon.custom_domain','Domínio personalizado','addon','any',0,0,'custom_domain','{}',1,'draft'),
 ('addon.google_shopping','Google Shopping','addon','storefront',0,0,'google_shopping',ARRAY['plan.storefront.base'],1,'draft'),
 ('addon.bling','Bling','addon','any',0,0,'bling','{}',1,'draft'),
 ('addon.tiktok_shop','TikTok Shop','addon','storefront',0,0,'tiktok_shop',ARRAY['plan.storefront.base'],1,'draft'),
 ('service.ai.usage','Uso de IA','consumption','any',0,0,'ai_usage','{}',1,'draft');
-- Only owner-authorized introductory prices. No addon/tier price is invented.
INSERT INTO commercial_private.offers(
 service_code,price_version,label,currency,cycle,unit_cents,
 min_quantity,max_quantity,limits,sellable,feature_enabled)
SELECT d.code,'launch-2026-12-v1',d.display_name,'BRL','MONTHLY',
 CASE d.sales_mode WHEN 'catalog' THEN 1490 ELSE 1990 END,
 1,1,jsonb_build_object('products',d.product_units,
  'photos_per_product',d.photo_units),true,true
FROM commercial_private.offer_definitions d WHERE d.kind='base';
INSERT INTO commercial_private.offer_availability(
 service_code,current_offer_id,sales_enabled,feature_enabled)
SELECT o.service_code,o.id,true,true
FROM commercial_private.offers o JOIN commercial_private.offer_definitions d
 ON d.code=o.service_code WHERE d.kind='base';

-- All direct money, revisions and grants remain behind SECURITY DEFINER RPCs
-- with authenticated server checks. Adão never grants table writes to clients.
COMMIT;
