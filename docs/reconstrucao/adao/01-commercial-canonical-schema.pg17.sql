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

-- Contract revision belongs to the single base subscription. It is separate
-- from the remote confirmed monthly payment amount, which only Roberto updates.
ALTER TABLE public.subscriptions
 ADD COLUMN commercial_revision bigint NOT NULL DEFAULT 0 CHECK(commercial_revision>=0),
 ADD COLUMN commercial_target_cents integer CHECK(commercial_target_cents>0);

-- Full desired recurring basket and the baseline paid items are frozen in the
-- quote. No second catalog or extra subscription status tables.
ALTER TABLE commercial_private.quotes
 ADD COLUMN quoted_revision bigint NOT NULL DEFAULT 0 CHECK(quoted_revision>=0),
 ADD COLUMN previous_monthly_cents integer NOT NULL DEFAULT 0 CHECK(previous_monthly_cents>=0),
 ADD COLUMN previous_items jsonb NOT NULL DEFAULT '[]'::jsonb
  CHECK(jsonb_typeof(previous_items)='array'),
 ADD COLUMN change_kind text NOT NULL DEFAULT 'initial'
  CHECK(change_kind IN ('initial','additional','increase','upgrade','reduction','cancel_addon','renewal')),
 ADD COLUMN cycle_start date,
 ADD COLUMN cycle_end_exclusive date,
 ADD COLUMN activation_preference text NOT NULL DEFAULT 'immediate'
  CHECK(activation_preference IN ('immediate','next_renewal'));

ALTER TABLE commercial_private.operations
 ADD COLUMN scheduled_for date,
 ADD COLUMN quoted_revision bigint NOT NULL DEFAULT 0 CHECK(quoted_revision>=0),
 ADD COLUMN valid_until timestamptz,
 ADD COLUMN operation_kind text NOT NULL DEFAULT 'initial'
  CHECK(operation_kind IN ('initial','additional','increase','upgrade','reduction','cancel_addon','renewal'));

-- The historical per-base-service pending index blocks a second unrelated
-- addon operation. Replace with deterministic per-offer conflict checks
-- serialized on the base subscription row.
DROP INDEX IF EXISTS commercial_private.commercial_one_pending_recurring_service;
CREATE INDEX commercial_open_operation_by_subscription
 ON commercial_private.operations(contract_id,created_at)
 WHERE state IN ('reserved','pending','reconciling');

-- Immutable effect plan per operation; this is the exact change set, not a
-- second contracted-item state. A pending operation only blocks another pending
-- operation touching the SAME offer code.
CREATE TABLE commercial_private.operation_changes(
 operation_id uuid NOT NULL REFERENCES commercial_private.operations(id),
 offer_code text NOT NULL REFERENCES commercial_private.offer_definitions(code),
 change_kind text NOT NULL CHECK(change_kind IN ('add','increase','upgrade','reduce','remove')),
 prior_quantity integer NOT NULL CHECK(prior_quantity>=0),
 next_quantity integer NOT NULL CHECK(next_quantity>=0),
 price_version text,
 unit_cents integer CHECK(unit_cents>0),
 PRIMARY KEY(operation_id,offer_code),
 CHECK(prior_quantity<>next_quantity OR change_kind='upgrade'),
 CHECK((next_quantity=0 AND price_version IS NULL AND unit_cents IS NULL)
  OR (next_quantity>0 AND price_version IS NOT NULL AND unit_cents IS NOT NULL))
);
CREATE INDEX commercial_change_by_offer ON commercial_private.operation_changes(offer_code,operation_id);
ALTER TABLE commercial_private.operation_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON commercial_private.operation_changes FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON commercial_private.operation_changes TO service_role;

-- Roberto issues a signed, immutable financial term after the commercial
-- composition. No client or merchant can insert prorata amounts.
CREATE TABLE commercial_private.financial_quotes(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 quote_id uuid NOT NULL UNIQUE REFERENCES commercial_private.quotes(id),
 subscription_id uuid NOT NULL REFERENCES public.subscriptions(id),
 store_id uuid NOT NULL REFERENCES public.stores(id),
 environment text NOT NULL CHECK(environment IN ('sandbox','production')),
 account_id text NOT NULL,
 contract_revision bigint NOT NULL CHECK(contract_revision>=0),
 previous_cents integer NOT NULL CHECK(previous_cents>=0),
 next_cents integer NOT NULL CHECK(next_cents>0),
 proportional_cents integer NOT NULL CHECK(proportional_cents>=0),
 charge_cents integer NOT NULL CHECK(charge_cents>=0),
 mode text NOT NULL CHECK(mode IN ('pix_proportional','next_renewal','renewal')),
 cycle_start date NOT NULL,cycle_end_exclusive date NOT NULL,
 activation_on date NOT NULL,renewal_on date NOT NULL,
 valid_until timestamptz NOT NULL,
 minimum_cents integer NOT NULL CHECK(minimum_cents>=500),
 terms_hash text NOT NULL CHECK(terms_hash ~ '^[a-f0-9]{64}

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

-- Financial terms and provider identity cannot be altered after issuance.
CREATE TRIGGER commercial_finance_quote_immutable
 BEFORE UPDATE OR DELETE ON commercial_private.financial_quotes
 FOR EACH ROW EXECUTE FUNCTION commercial_private.immutable_quote_guard();
CREATE TRIGGER commercial_finance_lines_immutable
 BEFORE UPDATE OR DELETE ON commercial_private.financial_quote_lines
 FOR EACH ROW EXECUTE FUNCTION commercial_private.immutable_quote_guard();
CREATE TRIGGER commercial_operation_binding_immutable
 BEFORE UPDATE OR DELETE ON commercial_private.operation_payment_bindings
 FOR EACH ROW EXECUTE FUNCTION commercial_private.immutable_quote_guard();
CREATE TRIGGER commercial_binding_lines_immutable
 BEFORE UPDATE OR DELETE ON commercial_private.payment_binding_lines
 FOR EACH ROW EXECUTE FUNCTION commercial_private.immutable_quote_guard();
CREATE TRIGGER commercial_operation_changes_immutable
 BEFORE UPDATE OR DELETE ON commercial_private.operation_changes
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
),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(subscription_id,store_id) REFERENCES public.subscriptions(id,store_id),
 CHECK(cycle_start<cycle_end_exclusive AND cycle_end_exclusive=renewal_on),
 CHECK(activation_on BETWEEN cycle_start AND cycle_end_exclusive),
 CHECK(charge_cents=0 OR charge_cents>=minimum_cents),
 CHECK((mode='pix_proportional' AND charge_cents>0 AND activation_on<renewal_on)
  OR (mode IN ('next_renewal','renewal') AND charge_cents=0 AND activation_on=renewal_on))
);
CREATE TABLE commercial_private.financial_quote_lines(
 financial_quote_id uuid NOT NULL REFERENCES commercial_private.financial_quotes(id),
 offer_code text NOT NULL REFERENCES commercial_private.offer_definitions(code),
 allocated_cents integer NOT NULL CHECK(allocated_cents>=0),
 PRIMARY KEY(financial_quote_id,offer_code)
);
-- Roberto must verify sum(lines)=charge_cents before publication. Adão's
-- acceptance also checks the complete sum under FOR SHARE; no default amount.

-- One exact provider payment identity per commercial operation. Roberto owns
-- INSERT, including the initial invoice and renewal. No chronology/value
-- matching may substitute this explicit binding.
CREATE TABLE commercial_private.operation_payment_bindings(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 operation_id uuid REFERENCES commercial_private.operations(id),
 quote_id uuid REFERENCES commercial_private.quotes(id),
 subscription_id uuid NOT NULL,store_id uuid NOT NULL,
 environment text NOT NULL CHECK(environment IN ('sandbox','production')),
 account_id text NOT NULL,
 provider_payment_id text NOT NULL UNIQUE,
 charge_cents integer NOT NULL CHECK(charge_cents>0),
 coverage_from date NOT NULL,coverage_until_exclusive date NOT NULL,
 kind text NOT NULL CHECK(kind IN ('initial','proportional','renewal')),
 financial_quote_id uuid REFERENCES commercial_private.financial_quotes(id),
 bound_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(subscription_id,store_id) REFERENCES public.subscriptions(id,store_id),
 UNIQUE(operation_id),
 CHECK(coverage_from<coverage_until_exclusive),
 CHECK((kind='renewal' AND ((operation_id IS NULL AND quote_id IS NULL)
   OR (operation_id IS NOT NULL AND quote_id IS NOT NULL)))
   OR (kind IN ('initial','proportional') AND operation_id IS NOT NULL AND quote_id IS NOT NULL)),
 CHECK((kind='proportional' AND financial_quote_id IS NOT NULL) OR kind<>'proportional')
);

-- Invoice allocation belongs to Roberto, not Adão. Renewal rows point to
-- existing item IDs, so a new monthly payment covers existing rights without
-- recreating those contracts. A charge with multiple items is entered ONCE.
CREATE TABLE commercial_private.payment_binding_lines(
 binding_id uuid NOT NULL REFERENCES commercial_private.operation_payment_bindings(id),
 subscription_item_id uuid NOT NULL REFERENCES commercial_private.subscription_items(id),
 allocated_cents integer NOT NULL CHECK(allocated_cents>=0),
 PRIMARY KEY(binding_id,subscription_item_id)
);
ALTER TABLE commercial_private.payment_binding_lines ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON commercial_private.payment_binding_lines FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON commercial_private.payment_binding_lines TO service_role;

-- Item coverage records a paid item/period and its actual source job.
-- Multiple items may share one paid charge and one verified job. This is
-- evidence allocation, not another entitlement or billing charge table.
CREATE TABLE commercial_private.item_coverage(
 subscription_item_id uuid NOT NULL REFERENCES commercial_private.subscription_items(id),
 coverage_id uuid NOT NULL REFERENCES commercial_private.coverage(id),
 source_job_id bigint NOT NULL REFERENCES billing_private.observations(job_id),
 operation_id uuid REFERENCES commercial_private.operations(id),
 allocated_cents integer NOT NULL CHECK(allocated_cents>=0),
 PRIMARY KEY(subscription_item_id,coverage_id),
 UNIQUE(subscription_item_id,source_job_id)
);
CREATE INDEX commercial_item_coverage_evidence ON commercial_private.item_coverage(
 coverage_id,source_job_id,subscription_item_id);

-- A line-specific payment can be reversed without touching unrelated lots.
CREATE INDEX commercial_item_origin ON commercial_private.subscription_items(
 subscription_id,offer_code,starts_on,source_operation_id);

-- These are private, RLS-protected financial inputs; only Roberto's verified
-- writer can bind payment/finance quotes. Not even service_role may INSERT.
ALTER TABLE commercial_private.financial_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial_private.financial_quote_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial_private.operation_payment_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial_private.item_coverage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON commercial_private.financial_quotes,
 commercial_private.financial_quote_lines,commercial_private.operation_payment_bindings,
 commercial_private.item_coverage FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON commercial_private.financial_quotes,
 commercial_private.financial_quote_lines,commercial_private.operation_payment_bindings,
 commercial_private.item_coverage TO service_role;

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
