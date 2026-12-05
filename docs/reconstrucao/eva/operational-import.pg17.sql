-- CANDIDATE ONLY / EVA + ADAO REVIEW REQUIRED. DO NOT APPLY IN PRODUCTION.
-- Requires Adão's definitive public.commercial_operational_access(shop,operation)
-- returning the contract in src/features/commerce/operation-contract.ts.
-- Exact limits must be read INSIDE the same transaction that inserts products.
-- This is not a migration: conflicting historical personalized constraints and
-- the retired import RPC ACLs must be reconciled by Eva before installation.
BEGIN;
SET LOCAL lock_timeout='5s';

CREATE OR REPLACE FUNCTION public.commercial_import_catalog_atomic(
  shop uuid, backup_digest text, category_names text[], products jsonb, category_photos jsonb
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $body$
DECLARE
  right_json jsonb; caps jsonb;
  max_products integer; max_photos integer; max_categories integer; max_variants integer;
  existing_products integer; existing_categories integer; new_categories integer;
  item jsonb; line jsonb; photo_count integer; result boolean;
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

  -- All competing product writers must observe the same tenant lock ordering.
  PERFORM 1 FROM public.stores WHERE id=shop AND owner_id=auth.uid()
    AND suspended_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'OPERATION_TENANT_DENIED' USING errcode='42501'; END IF;

  -- This invokes Adão's only live authority. NO merchant_paid_access,
  -- subscriptions, old trials, JWT entitlement or cached grant fallback.
  right_json:=public.commercial_operational_access(shop,'catalog.import');
  IF right_json IS NULL OR right_json->>'storeId' IS DISTINCT FROM shop::text
    OR right_json->>'operation' IS DISTINCT FROM 'catalog.import'
    OR right_json->>'version' IS DISTINCT FROM '1'
    OR right_json->>'allowed' IS DISTINCT FROM 'true'
  THEN RAISE EXCEPTION 'COMMERCIAL_DENIED' USING errcode='42501'; END IF;
  caps:=right_json->'limits';
  IF jsonb_typeof(caps) IS DISTINCT FROM 'object'
    OR coalesce(caps->>'maxProducts','') !~ '^\d{1,9}
    OR coalesce(caps->>'maxPhotosPerProduct','') !~ '^\d{1,9}
    OR (caps->>'maxCategories' IS NOT NULL AND (caps->>'maxCategories') !~ '^\d{1,9}
    OR (caps->>'maxVariantsPerProduct' IS NOT NULL AND (caps->>'maxVariantsPerProduct') !~ '^\d{1,9}
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  max_products:=(caps->>'maxProducts')::integer;
  max_photos:=(caps->>'maxPhotosPerProduct')::integer;
  max_categories:=(caps->>'maxCategories')::integer;
  max_variants:=(caps->>'maxVariantsPerProduct')::integer;

  SELECT count(*) INTO existing_products FROM public.products WHERE store_id=shop;
  IF existing_products+jsonb_array_length(products)>max_products
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
  SELECT count(*) INTO existing_categories FROM public.categories WHERE store_id=shop;
  SELECT count(*) INTO new_categories FROM (
    SELECT DISTINCT trim(c.name) AS category_name FROM unnest(category_names) AS c(name)
    WHERE nullif(trim(c.name),'') IS NOT NULL
  ) names WHERE NOT EXISTS (
    SELECT 1 FROM public.categories existing
    WHERE existing.store_id=shop AND existing.name=names.category_name
  );
  IF max_categories IS NOT NULL AND existing_categories+new_categories>max_categories
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(products) AS item(value) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'photos') IS DISTINCT FROM 'array'
      OR jsonb_typeof(item->'variants') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;
    IF jsonb_array_length(item->'variants') NOT BETWEEN 1 AND 100 OR (max_variants IS NOT NULL AND jsonb_array_length(item->'variants')>max_variants)
    THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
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
  RETURN result;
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
COMMIT;

    OR (caps->>'maxPhotosPerProduct') !~ '^\d{1,9}$'
    OR (caps->>'maxCategories') !~ '^\d{1,9}$'
    OR (caps->>'maxVariantsPerProduct') !~ '^\d{1,9}$'
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  max_products:=(caps->>'maxProducts')::integer;
  max_photos:=(caps->>'maxPhotosPerProduct')::integer;
  max_categories:=(caps->>'maxCategories')::integer;
  max_variants:=(caps->>'maxVariantsPerProduct')::integer;

  SELECT count(*) INTO existing_products FROM public.products WHERE store_id=shop;
  IF existing_products+jsonb_array_length(products)>max_products
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
  SELECT count(*) INTO existing_categories FROM public.categories WHERE store_id=shop;
  SELECT count(*) INTO new_categories FROM (
    SELECT DISTINCT trim(c.name) AS category_name FROM unnest(category_names) AS c(name)
    WHERE nullif(trim(c.name),'') IS NOT NULL
  ) names WHERE NOT EXISTS (
    SELECT 1 FROM public.categories existing
    WHERE existing.store_id=shop AND existing.name=names.category_name
  );
  IF existing_categories+new_categories>max_categories
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(products) AS item(value) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'photos') IS DISTINCT FROM 'array'
      OR jsonb_typeof(item->'variants') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;
    IF jsonb_array_length(item->'variants') NOT BETWEEN 1 AND max_variants
    THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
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
  RETURN result;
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
COMMIT;

    OR (caps->>'maxCategories') !~ '^\d{1,9}$'
    OR (caps->>'maxVariantsPerProduct') !~ '^\d{1,9}$'
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  max_products:=(caps->>'maxProducts')::integer;
  max_photos:=(caps->>'maxPhotosPerProduct')::integer;
  max_categories:=(caps->>'maxCategories')::integer;
  max_variants:=(caps->>'maxVariantsPerProduct')::integer;

  SELECT count(*) INTO existing_products FROM public.products WHERE store_id=shop;
  IF existing_products+jsonb_array_length(products)>max_products
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
  SELECT count(*) INTO existing_categories FROM public.categories WHERE store_id=shop;
  SELECT count(*) INTO new_categories FROM (
    SELECT DISTINCT trim(c.name) AS category_name FROM unnest(category_names) AS c(name)
    WHERE nullif(trim(c.name),'') IS NOT NULL
  ) names WHERE NOT EXISTS (
    SELECT 1 FROM public.categories existing
    WHERE existing.store_id=shop AND existing.name=names.category_name
  );
  IF existing_categories+new_categories>max_categories
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(products) AS item(value) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'photos') IS DISTINCT FROM 'array'
      OR jsonb_typeof(item->'variants') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;
    IF jsonb_array_length(item->'variants') NOT BETWEEN 1 AND max_variants
    THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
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
  RETURN result;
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
COMMIT;

    OR (caps->>'maxPhotosPerProduct') !~ '^\d{1,9}$'
    OR (caps->>'maxCategories') !~ '^\d{1,9}$'
    OR (caps->>'maxVariantsPerProduct') !~ '^\d{1,9}$'
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  max_products:=(caps->>'maxProducts')::integer;
  max_photos:=(caps->>'maxPhotosPerProduct')::integer;
  max_categories:=(caps->>'maxCategories')::integer;
  max_variants:=(caps->>'maxVariantsPerProduct')::integer;

  SELECT count(*) INTO existing_products FROM public.products WHERE store_id=shop;
  IF existing_products+jsonb_array_length(products)>max_products
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
  SELECT count(*) INTO existing_categories FROM public.categories WHERE store_id=shop;
  SELECT count(*) INTO new_categories FROM (
    SELECT DISTINCT trim(c.name) AS category_name FROM unnest(category_names) AS c(name)
    WHERE nullif(trim(c.name),'') IS NOT NULL
  ) names WHERE NOT EXISTS (
    SELECT 1 FROM public.categories existing
    WHERE existing.store_id=shop AND existing.name=names.category_name
  );
  IF existing_categories+new_categories>max_categories
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(products) AS item(value) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'photos') IS DISTINCT FROM 'array'
      OR jsonb_typeof(item->'variants') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;
    IF jsonb_array_length(item->'variants') NOT BETWEEN 1 AND max_variants
    THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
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
  RETURN result;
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
COMMIT;
)
    OR (caps->>'maxVariantsPerProduct') !~ '^\d{1,9}$'
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  max_products:=(caps->>'maxProducts')::integer;
  max_photos:=(caps->>'maxPhotosPerProduct')::integer;
  max_categories:=(caps->>'maxCategories')::integer;
  max_variants:=(caps->>'maxVariantsPerProduct')::integer;

  SELECT count(*) INTO existing_products FROM public.products WHERE store_id=shop;
  IF existing_products+jsonb_array_length(products)>max_products
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
  SELECT count(*) INTO existing_categories FROM public.categories WHERE store_id=shop;
  SELECT count(*) INTO new_categories FROM (
    SELECT DISTINCT trim(c.name) AS category_name FROM unnest(category_names) AS c(name)
    WHERE nullif(trim(c.name),'') IS NOT NULL
  ) names WHERE NOT EXISTS (
    SELECT 1 FROM public.categories existing
    WHERE existing.store_id=shop AND existing.name=names.category_name
  );
  IF existing_categories+new_categories>max_categories
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(products) AS item(value) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'photos') IS DISTINCT FROM 'array'
      OR jsonb_typeof(item->'variants') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;
    IF jsonb_array_length(item->'variants') NOT BETWEEN 1 AND max_variants
    THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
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
  RETURN result;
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
COMMIT;

    OR (caps->>'maxPhotosPerProduct') !~ '^\d{1,9}$'
    OR (caps->>'maxCategories') !~ '^\d{1,9}$'
    OR (caps->>'maxVariantsPerProduct') !~ '^\d{1,9}$'
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  max_products:=(caps->>'maxProducts')::integer;
  max_photos:=(caps->>'maxPhotosPerProduct')::integer;
  max_categories:=(caps->>'maxCategories')::integer;
  max_variants:=(caps->>'maxVariantsPerProduct')::integer;

  SELECT count(*) INTO existing_products FROM public.products WHERE store_id=shop;
  IF existing_products+jsonb_array_length(products)>max_products
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
  SELECT count(*) INTO existing_categories FROM public.categories WHERE store_id=shop;
  SELECT count(*) INTO new_categories FROM (
    SELECT DISTINCT trim(c.name) AS category_name FROM unnest(category_names) AS c(name)
    WHERE nullif(trim(c.name),'') IS NOT NULL
  ) names WHERE NOT EXISTS (
    SELECT 1 FROM public.categories existing
    WHERE existing.store_id=shop AND existing.name=names.category_name
  );
  IF existing_categories+new_categories>max_categories
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(products) AS item(value) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'photos') IS DISTINCT FROM 'array'
      OR jsonb_typeof(item->'variants') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;
    IF jsonb_array_length(item->'variants') NOT BETWEEN 1 AND max_variants
    THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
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
  RETURN result;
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
COMMIT;

    OR (caps->>'maxCategories') !~ '^\d{1,9}$'
    OR (caps->>'maxVariantsPerProduct') !~ '^\d{1,9}$'
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  max_products:=(caps->>'maxProducts')::integer;
  max_photos:=(caps->>'maxPhotosPerProduct')::integer;
  max_categories:=(caps->>'maxCategories')::integer;
  max_variants:=(caps->>'maxVariantsPerProduct')::integer;

  SELECT count(*) INTO existing_products FROM public.products WHERE store_id=shop;
  IF existing_products+jsonb_array_length(products)>max_products
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
  SELECT count(*) INTO existing_categories FROM public.categories WHERE store_id=shop;
  SELECT count(*) INTO new_categories FROM (
    SELECT DISTINCT trim(c.name) AS category_name FROM unnest(category_names) AS c(name)
    WHERE nullif(trim(c.name),'') IS NOT NULL
  ) names WHERE NOT EXISTS (
    SELECT 1 FROM public.categories existing
    WHERE existing.store_id=shop AND existing.name=names.category_name
  );
  IF existing_categories+new_categories>max_categories
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(products) AS item(value) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'photos') IS DISTINCT FROM 'array'
      OR jsonb_typeof(item->'variants') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;
    IF jsonb_array_length(item->'variants') NOT BETWEEN 1 AND max_variants
    THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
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
  RETURN result;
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
COMMIT;

    OR (caps->>'maxPhotosPerProduct') !~ '^\d{1,9}$'
    OR (caps->>'maxCategories') !~ '^\d{1,9}$'
    OR (caps->>'maxVariantsPerProduct') !~ '^\d{1,9}$'
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  max_products:=(caps->>'maxProducts')::integer;
  max_photos:=(caps->>'maxPhotosPerProduct')::integer;
  max_categories:=(caps->>'maxCategories')::integer;
  max_variants:=(caps->>'maxVariantsPerProduct')::integer;

  SELECT count(*) INTO existing_products FROM public.products WHERE store_id=shop;
  IF existing_products+jsonb_array_length(products)>max_products
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
  SELECT count(*) INTO existing_categories FROM public.categories WHERE store_id=shop;
  SELECT count(*) INTO new_categories FROM (
    SELECT DISTINCT trim(c.name) AS category_name FROM unnest(category_names) AS c(name)
    WHERE nullif(trim(c.name),'') IS NOT NULL
  ) names WHERE NOT EXISTS (
    SELECT 1 FROM public.categories existing
    WHERE existing.store_id=shop AND existing.name=names.category_name
  );
  IF existing_categories+new_categories>max_categories
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(products) AS item(value) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'photos') IS DISTINCT FROM 'array'
      OR jsonb_typeof(item->'variants') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;
    IF jsonb_array_length(item->'variants') NOT BETWEEN 1 AND max_variants
    THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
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
  RETURN result;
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
COMMIT;
)
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  max_products:=(caps->>'maxProducts')::integer;
  max_photos:=(caps->>'maxPhotosPerProduct')::integer;
  max_categories:=(caps->>'maxCategories')::integer;
  max_variants:=(caps->>'maxVariantsPerProduct')::integer;

  SELECT count(*) INTO existing_products FROM public.products WHERE store_id=shop;
  IF existing_products+jsonb_array_length(products)>max_products
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
  SELECT count(*) INTO existing_categories FROM public.categories WHERE store_id=shop;
  SELECT count(*) INTO new_categories FROM (
    SELECT DISTINCT trim(c.name) AS category_name FROM unnest(category_names) AS c(name)
    WHERE nullif(trim(c.name),'') IS NOT NULL
  ) names WHERE NOT EXISTS (
    SELECT 1 FROM public.categories existing
    WHERE existing.store_id=shop AND existing.name=names.category_name
  );
  IF existing_categories+new_categories>max_categories
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(products) AS item(value) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'photos') IS DISTINCT FROM 'array'
      OR jsonb_typeof(item->'variants') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;
    IF jsonb_array_length(item->'variants') NOT BETWEEN 1 AND max_variants
    THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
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
  RETURN result;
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
COMMIT;

    OR (caps->>'maxPhotosPerProduct') !~ '^\d{1,9}$'
    OR (caps->>'maxCategories') !~ '^\d{1,9}$'
    OR (caps->>'maxVariantsPerProduct') !~ '^\d{1,9}$'
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  max_products:=(caps->>'maxProducts')::integer;
  max_photos:=(caps->>'maxPhotosPerProduct')::integer;
  max_categories:=(caps->>'maxCategories')::integer;
  max_variants:=(caps->>'maxVariantsPerProduct')::integer;

  SELECT count(*) INTO existing_products FROM public.products WHERE store_id=shop;
  IF existing_products+jsonb_array_length(products)>max_products
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
  SELECT count(*) INTO existing_categories FROM public.categories WHERE store_id=shop;
  SELECT count(*) INTO new_categories FROM (
    SELECT DISTINCT trim(c.name) AS category_name FROM unnest(category_names) AS c(name)
    WHERE nullif(trim(c.name),'') IS NOT NULL
  ) names WHERE NOT EXISTS (
    SELECT 1 FROM public.categories existing
    WHERE existing.store_id=shop AND existing.name=names.category_name
  );
  IF existing_categories+new_categories>max_categories
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(products) AS item(value) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'photos') IS DISTINCT FROM 'array'
      OR jsonb_typeof(item->'variants') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;
    IF jsonb_array_length(item->'variants') NOT BETWEEN 1 AND max_variants
    THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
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
  RETURN result;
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
COMMIT;

    OR (caps->>'maxCategories') !~ '^\d{1,9}$'
    OR (caps->>'maxVariantsPerProduct') !~ '^\d{1,9}$'
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  max_products:=(caps->>'maxProducts')::integer;
  max_photos:=(caps->>'maxPhotosPerProduct')::integer;
  max_categories:=(caps->>'maxCategories')::integer;
  max_variants:=(caps->>'maxVariantsPerProduct')::integer;

  SELECT count(*) INTO existing_products FROM public.products WHERE store_id=shop;
  IF existing_products+jsonb_array_length(products)>max_products
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
  SELECT count(*) INTO existing_categories FROM public.categories WHERE store_id=shop;
  SELECT count(*) INTO new_categories FROM (
    SELECT DISTINCT trim(c.name) AS category_name FROM unnest(category_names) AS c(name)
    WHERE nullif(trim(c.name),'') IS NOT NULL
  ) names WHERE NOT EXISTS (
    SELECT 1 FROM public.categories existing
    WHERE existing.store_id=shop AND existing.name=names.category_name
  );
  IF existing_categories+new_categories>max_categories
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(products) AS item(value) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'photos') IS DISTINCT FROM 'array'
      OR jsonb_typeof(item->'variants') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;
    IF jsonb_array_length(item->'variants') NOT BETWEEN 1 AND max_variants
    THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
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
  RETURN result;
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
COMMIT;

    OR (caps->>'maxPhotosPerProduct') !~ '^\d{1,9}$'
    OR (caps->>'maxCategories') !~ '^\d{1,9}$'
    OR (caps->>'maxVariantsPerProduct') !~ '^\d{1,9}$'
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  max_products:=(caps->>'maxProducts')::integer;
  max_photos:=(caps->>'maxPhotosPerProduct')::integer;
  max_categories:=(caps->>'maxCategories')::integer;
  max_variants:=(caps->>'maxVariantsPerProduct')::integer;

  SELECT count(*) INTO existing_products FROM public.products WHERE store_id=shop;
  IF existing_products+jsonb_array_length(products)>max_products
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
  SELECT count(*) INTO existing_categories FROM public.categories WHERE store_id=shop;
  SELECT count(*) INTO new_categories FROM (
    SELECT DISTINCT trim(c.name) AS category_name FROM unnest(category_names) AS c(name)
    WHERE nullif(trim(c.name),'') IS NOT NULL
  ) names WHERE NOT EXISTS (
    SELECT 1 FROM public.categories existing
    WHERE existing.store_id=shop AND existing.name=names.category_name
  );
  IF existing_categories+new_categories>max_categories
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(products) AS item(value) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'photos') IS DISTINCT FROM 'array'
      OR jsonb_typeof(item->'variants') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;
    IF jsonb_array_length(item->'variants') NOT BETWEEN 1 AND max_variants
    THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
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
  RETURN result;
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
COMMIT;
)
    OR (caps->>'maxVariantsPerProduct') !~ '^\d{1,9}$'
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  max_products:=(caps->>'maxProducts')::integer;
  max_photos:=(caps->>'maxPhotosPerProduct')::integer;
  max_categories:=(caps->>'maxCategories')::integer;
  max_variants:=(caps->>'maxVariantsPerProduct')::integer;

  SELECT count(*) INTO existing_products FROM public.products WHERE store_id=shop;
  IF existing_products+jsonb_array_length(products)>max_products
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
  SELECT count(*) INTO existing_categories FROM public.categories WHERE store_id=shop;
  SELECT count(*) INTO new_categories FROM (
    SELECT DISTINCT trim(c.name) AS category_name FROM unnest(category_names) AS c(name)
    WHERE nullif(trim(c.name),'') IS NOT NULL
  ) names WHERE NOT EXISTS (
    SELECT 1 FROM public.categories existing
    WHERE existing.store_id=shop AND existing.name=names.category_name
  );
  IF existing_categories+new_categories>max_categories
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(products) AS item(value) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'photos') IS DISTINCT FROM 'array'
      OR jsonb_typeof(item->'variants') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;
    IF jsonb_array_length(item->'variants') NOT BETWEEN 1 AND max_variants
    THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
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
  RETURN result;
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
COMMIT;

    OR (caps->>'maxPhotosPerProduct') !~ '^\d{1,9}$'
    OR (caps->>'maxCategories') !~ '^\d{1,9}$'
    OR (caps->>'maxVariantsPerProduct') !~ '^\d{1,9}$'
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  max_products:=(caps->>'maxProducts')::integer;
  max_photos:=(caps->>'maxPhotosPerProduct')::integer;
  max_categories:=(caps->>'maxCategories')::integer;
  max_variants:=(caps->>'maxVariantsPerProduct')::integer;

  SELECT count(*) INTO existing_products FROM public.products WHERE store_id=shop;
  IF existing_products+jsonb_array_length(products)>max_products
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
  SELECT count(*) INTO existing_categories FROM public.categories WHERE store_id=shop;
  SELECT count(*) INTO new_categories FROM (
    SELECT DISTINCT trim(c.name) AS category_name FROM unnest(category_names) AS c(name)
    WHERE nullif(trim(c.name),'') IS NOT NULL
  ) names WHERE NOT EXISTS (
    SELECT 1 FROM public.categories existing
    WHERE existing.store_id=shop AND existing.name=names.category_name
  );
  IF existing_categories+new_categories>max_categories
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(products) AS item(value) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'photos') IS DISTINCT FROM 'array'
      OR jsonb_typeof(item->'variants') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;
    IF jsonb_array_length(item->'variants') NOT BETWEEN 1 AND max_variants
    THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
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
  RETURN result;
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
COMMIT;

    OR (caps->>'maxCategories') !~ '^\d{1,9}$'
    OR (caps->>'maxVariantsPerProduct') !~ '^\d{1,9}$'
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  max_products:=(caps->>'maxProducts')::integer;
  max_photos:=(caps->>'maxPhotosPerProduct')::integer;
  max_categories:=(caps->>'maxCategories')::integer;
  max_variants:=(caps->>'maxVariantsPerProduct')::integer;

  SELECT count(*) INTO existing_products FROM public.products WHERE store_id=shop;
  IF existing_products+jsonb_array_length(products)>max_products
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
  SELECT count(*) INTO existing_categories FROM public.categories WHERE store_id=shop;
  SELECT count(*) INTO new_categories FROM (
    SELECT DISTINCT trim(c.name) AS category_name FROM unnest(category_names) AS c(name)
    WHERE nullif(trim(c.name),'') IS NOT NULL
  ) names WHERE NOT EXISTS (
    SELECT 1 FROM public.categories existing
    WHERE existing.store_id=shop AND existing.name=names.category_name
  );
  IF existing_categories+new_categories>max_categories
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(products) AS item(value) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'photos') IS DISTINCT FROM 'array'
      OR jsonb_typeof(item->'variants') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;
    IF jsonb_array_length(item->'variants') NOT BETWEEN 1 AND max_variants
    THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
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
  RETURN result;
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
COMMIT;

    OR (caps->>'maxPhotosPerProduct') !~ '^\d{1,9}$'
    OR (caps->>'maxCategories') !~ '^\d{1,9}$'
    OR (caps->>'maxVariantsPerProduct') !~ '^\d{1,9}$'
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  max_products:=(caps->>'maxProducts')::integer;
  max_photos:=(caps->>'maxPhotosPerProduct')::integer;
  max_categories:=(caps->>'maxCategories')::integer;
  max_variants:=(caps->>'maxVariantsPerProduct')::integer;

  SELECT count(*) INTO existing_products FROM public.products WHERE store_id=shop;
  IF existing_products+jsonb_array_length(products)>max_products
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
  SELECT count(*) INTO existing_categories FROM public.categories WHERE store_id=shop;
  SELECT count(*) INTO new_categories FROM (
    SELECT DISTINCT trim(c.name) AS category_name FROM unnest(category_names) AS c(name)
    WHERE nullif(trim(c.name),'') IS NOT NULL
  ) names WHERE NOT EXISTS (
    SELECT 1 FROM public.categories existing
    WHERE existing.store_id=shop AND existing.name=names.category_name
  );
  IF existing_categories+new_categories>max_categories
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(products) AS item(value) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'photos') IS DISTINCT FROM 'array'
      OR jsonb_typeof(item->'variants') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'OPERATION_IMPORT_INVALID' USING errcode='22023'; END IF;
    IF jsonb_array_length(item->'variants') NOT BETWEEN 1 AND max_variants
    THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_REACHED' USING errcode='42501'; END IF;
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
  RETURN result;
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
COMMIT;
