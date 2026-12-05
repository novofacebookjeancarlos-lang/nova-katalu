-- CANDIDATE ONLY / EVA + ADAO REVIEW REQUIRED. DO NOT APPLY IN PRODUCTION.
-- Requires Adão's definitive public.commercial_operational_access(shop,operation)
-- returning the contract in src/features/commerce/operation-contract.ts.
-- Exact limits must be read INSIDE the same transaction that inserts products.
-- This is not a migration: conflicting historical personalized constraints and
-- the retired import RPC ACLs must be reconciled by Eva before installation.
BEGIN;
SET LOCAL lock_timeout='5s';

-- Bind idempotency receipt to the canonical *content*, not just a browser
-- provided archive digest. Old null-hash receipts require reconciliation.
ALTER TABLE public.catalog_imports ADD COLUMN IF NOT EXISTS payload_hash text;
ALTER TABLE public.catalog_imports DROP CONSTRAINT IF EXISTS catalog_imports_payload_hash_format;
ALTER TABLE public.catalog_imports ADD CONSTRAINT catalog_imports_payload_hash_format
 CHECK(payload_hash IS NULL OR payload_hash ~ '^[0-9a-f]{64}$');

CREATE OR REPLACE FUNCTION public.commercial_import_catalog_atomic(
  shop uuid, backup_digest text, category_names text[], products jsonb, category_photos jsonb
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $body$
DECLARE
  right_json jsonb; caps jsonb;
  max_products integer; max_photos integer;
  existing_products integer; photo_count integer; result boolean;
  item jsonb; receipt_hash text; receipt_prior text;
  -- Safety bounds, not subscriptions: 100 products and categories per file;
  -- at most 200 variants per product.
BEGIN
  IF auth.uid() IS NULL OR NOT public.owns_store(shop) THEN
    RAISE EXCEPTION 'OPERATION_TENANT_DENIED' USING errcode='42501'; END IF;
  IF backup_digest IS NULL OR backup_digest !~ '^[0-9a-f]{64}$'
    OR jsonb_typeof(products) IS DISTINCT FROM 'array'
    OR jsonb_typeof(category_photos) IS DISTINCT FROM 'array'
    OR category_names IS NULL THEN
    RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;
  IF jsonb_array_length(products) NOT BETWEEN 1 AND 100 OR cardinality(category_names)>100
    OR jsonb_array_length(category_photos)>100 THEN
    RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;

  -- Match Adão/Roberto lock order: advisory shop mutex BEFORE row locks.
  PERFORM personalized_private.lock_shop(shop);
  -- All competing product writers must observe the same tenant lock ordering.
  PERFORM 1 FROM public.stores WHERE id=shop AND owner_id=auth.uid()
    AND suspended_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'OPERATION_TENANT_DENIED' USING errcode='42501'; END IF;

  -- The store lock serializes the receipt and every competing product writer.
  -- Never let a spoofed/client-supplied digest hide a DIFFERENT payload.
  receipt_hash:=encode(sha256(convert_to(jsonb_build_object(
   'categoryNames',to_jsonb(category_names),'products',products,
   'categoryPhotos',category_photos)::text,'UTF8')),'hex');
  SELECT payload_hash INTO receipt_prior FROM public.catalog_imports
    WHERE store_id=shop AND digest=backup_digest FOR UPDATE;
  IF FOUND THEN
    IF receipt_prior IS DISTINCT FROM receipt_hash
    THEN RAISE EXCEPTION 'OPERATION_IMPORT_DIGEST_COLLISION' USING errcode='23505'; END IF;
    RETURN false;
  END IF;

  -- This invokes Adão's only live authority. NO merchant_paid_access,
  -- subscriptions, old trials, JWT entitlement or cached grant fallback.
  right_json:=public.commercial_operational_access(shop,'catalog.import');
  IF right_json IS NULL OR right_json->>'storeId' IS DISTINCT FROM shop::text
    OR right_json->>'operation' IS DISTINCT FROM 'catalog.import'
    OR right_json->>'version' IS DISTINCT FROM '1'
    OR right_json->>'allowed' IS DISTINCT FROM 'true'
  THEN RAISE EXCEPTION 'COMMERCIAL_DENIED' USING errcode='42501'; END IF;
  caps:=right_json->'limits';
  -- Verify types and non-NULL values BEFORE casting. Only Adão publishes
  -- product and per-product-photo limits: no invented commercial tiers.
  IF jsonb_typeof(caps) IS DISTINCT FROM 'object'
     OR jsonb_typeof(caps->'maxProducts') IS DISTINCT FROM 'number'
     OR jsonb_typeof(caps->'maxPhotosPerProduct') IS DISTINCT FROM 'number'
     OR (caps->>'maxProducts') !~ '^[0-9]{1,10}$'
     OR (caps->>'maxPhotosPerProduct') !~ '^[0-9]{1,10}$'
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  IF (caps->>'maxProducts')::numeric NOT BETWEEN 1 AND 2147483647
     OR (caps->>'maxPhotosPerProduct')::numeric NOT BETWEEN 1 AND 2147483647
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  max_products:=(caps->>'maxProducts')::integer;
  max_photos:=(caps->>'maxPhotosPerProduct')::integer;

  SELECT count(*) INTO existing_products FROM public.products WHERE store_id=shop;
  IF existing_products+jsonb_array_length(products)>max_products
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
  -- Categories are technical input only: the customer's existing count
  -- is not a commercial limit. Reject empty and excessively long names.
  IF EXISTS(SELECT 1 FROM unnest(category_names) AS c(name)
     WHERE c.name IS NULL OR length(trim(c.name)) NOT BETWEEN 1 AND 100)
  THEN RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(products) AS item(value) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'photos') IS DISTINCT FROM 'array'
      OR jsonb_typeof(item->'variants') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;
    IF jsonb_array_length(item->'variants') NOT BETWEEN 1 AND 200
    THEN RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;
    -- One photo = one distinct nonempty normalized reference across cover,
    -- gallery and variation photos; duplicates within one product count once.
    SELECT count(DISTINCT photo) INTO photo_count FROM (
      SELECT nullif(trim(value),'') AS photo FROM
        jsonb_array_elements_text(item->'photos') AS gallery(value)
      UNION ALL
      SELECT nullif(trim(variation->>'photo'),'') AS photo FROM
        jsonb_array_elements(item->'variants') AS v(variation)
    ) photos WHERE photo IS NOT NULL;
    IF photo_count>max_photos
    THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
  END LOOP;

  -- The M09 writer behind this import ultimately coordinates one product
  -- reservation and the unique stock ledger. A failure rolls back the receipt,
  -- categories, products, variant stock and this entire call atomically.
  result:=public.import_catalog_backup_with_category_images(
    shop,backup_digest,category_names,products,category_photos);
  IF result IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'OPERATION_IMPORT_RECEIPT_COLLISION' USING errcode='23505'; END IF;
  UPDATE public.catalog_imports SET payload_hash=receipt_hash
    WHERE store_id=shop AND digest=backup_digest;
  IF NOT FOUND THEN RAISE EXCEPTION 'OPERATION_IMPORT_RECEIPT_MISSING';END IF;
  RETURN true;
END $body$;

REVOKE ALL ON FUNCTION public.commercial_import_catalog_atomic(uuid,text,text[],jsonb,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.commercial_import_catalog_atomic(uuid,text,text[],jsonb,jsonb)
  TO authenticated;

-- CUTOVER MUST BE ATOMIC WITH THE NEW CLIENT + SQL APPROVAL:
-- old authenticated import paths must not bypass the commercial authority.
REVOKE EXECUTE ON FUNCTION public.import_catalog_backup(uuid,text,text[],jsonb)
  FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.import_catalog_backup_with_category_images(uuid,text,text[],jsonb,jsonb)
  FROM PUBLIC,anon,authenticated;
-- Direct receipt insertion by an owner can otherwise falsely mark a never
-- executed import as complete. Only the canonical transaction may write it.
REVOKE INSERT,UPDATE,DELETE ON public.catalog_imports
 FROM PUBLIC,anon,authenticated;
COMMIT;
