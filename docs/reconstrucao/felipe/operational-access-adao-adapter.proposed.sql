-- REVIEW ONLY: Felipe <-> Adão <-> Eva. NOT AN OFFICIAL MIGRATION.
-- Requires Adão's 01..03 reconstruction proposals in the isolated PG17.
-- No new prices, subscription states, wallet, billing updates or authority.
-- commercial_private.rights(shop) is Adão's sole source; every invocation
-- re-evaluates the state, so a committed paid bundle appears immediately.
BEGIN;
SET LOCAL lock_timeout='5s';

CREATE OR REPLACE FUNCTION public.commercial_operational_access(
 shop uuid, operation text
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $body$
DECLARE
 state jsonb; used_services text[]; required_service text;
 mode_value text; allowed_value boolean; code_value text:='COMMERCIAL_DENIED';
 caps jsonb; jwt_role text;
BEGIN
 IF shop IS NULL OR operation IS NULL OR operation <> ALL(ARRAY[
  'catalog.product.write','catalog.import','catalog.category.write','catalog.publish',
  'catalog.order','catalog.stock.write','storefront.checkout','media.upload',
  'ai.consume','ai.image','ai.bulk','integration.mercadopago',
  'integration.melhorenvio','integration.bling','integration.google_shopping',
  'integration.custom_domain','integration.tiktok_shop'
 ]) THEN RAISE EXCEPTION 'COMMERCIAL_OPERATION_INVALID' USING errcode='22023';END IF;

 jwt_role:=current_setting('request.jwt.claim.role',true);
 IF jwt_role IS DISTINCT FROM 'service_role'
  AND NOT commercial_private.owner_verified(shop,auth.uid())
 THEN RAISE EXCEPTION 'COMMERCIAL_OPERATION_SCOPE' USING errcode='42501'; END IF;

 state:=commercial_private.rights(shop);
 allowed_value:=coalesce((state->>'allowed')::boolean,false);
 mode_value:=state->>'mode';
 used_services:=ARRAY(SELECT jsonb_array_elements_text(coalesce(state->'services','[]'::jsonb)));
 required_service:=CASE operation
  WHEN 'integration.google_shopping' THEN 'google_shopping'
  WHEN 'integration.bling' THEN 'bling'
  WHEN 'integration.custom_domain' THEN 'custom_domain'
  WHEN 'integration.tiktok_shop' THEN 'tiktok_shop'
  WHEN 'ai.consume' THEN 'ai_usage'
  WHEN 'ai.image' THEN 'ai_usage'
  WHEN 'ai.bulk' THEN 'ai_usage'
  ELSE NULL END;

 IF operation IN ('storefront.checkout','integration.mercadopago','integration.melhorenvio')
  AND mode_value IS DISTINCT FROM 'storefront'
 THEN allowed_value:=false; END IF;
 IF required_service IS NOT NULL AND NOT (required_service=ANY(used_services))
 THEN allowed_value:=false; END IF;

 IF NOT allowed_value THEN
  IF state->>'reason'='store_suspended' THEN code_value:='COMMERCIAL_STORE_SUSPENDED';
  ELSIF state->>'reason'='no_verified_coverage' THEN code_value:='COMMERCIAL_CONTRACT_EXPIRED';
  ELSE code_value:='COMMERCIAL_DENIED'; END IF;
 END IF;

 IF allowed_value THEN
  -- Adão alone determines both limits. Enforce numeric JSON shape, exact
  -- integer representation and a positive INT4 range BEFORE any cast.
  IF jsonb_typeof(state->'limits') IS DISTINCT FROM 'object'
    OR jsonb_typeof(state->'limits'->'products') IS DISTINCT FROM 'number'
    OR jsonb_typeof(state->'limits'->'photos_per_product') IS DISTINCT FROM 'number'
    OR (state->'limits'->>'products') !~ '^[0-9]{1,10}
 RETURN jsonb_build_object(
  'version',1,'storeId',shop,'operation',operation,
  'allowed',allowed_value,'code',CASE WHEN allowed_value THEN NULL ELSE code_value END,
  'revision',pg_catalog.md5(state::text),
  'limits',CASE WHEN allowed_value THEN caps ELSE NULL END);
END $body$;
REVOKE ALL ON FUNCTION public.commercial_operational_access(uuid,text)
 FROM PUBLIC,anon,authenticated,service_role;
-- authenticated is only permitted on own tenant (checked inside function).
-- service_role is used by trusted APIs on behalf of anonymous shoppers.
GRANT EXECUTE ON FUNCTION public.commercial_operational_access(uuid,text)
 TO authenticated,service_role;
COMMIT;

-- Review gate: a production service must NEVER grant access using this adapter
-- before Adão 01..03 and verified paid/grant evidence have been installed.
-- Category/variation limits are intentionally absent: Adão hasn't priced or
-- published those capacities. Existing format hard caps are *not* commercial tiers.

    OR (state->'limits'->>'photos_per_product') !~ '^[0-9]{1,10}
 RETURN jsonb_build_object(
  'version',1,'storeId',shop,'operation',operation,
  'allowed',allowed_value,'code',CASE WHEN allowed_value THEN NULL ELSE code_value END,
  'revision',pg_catalog.md5(state::text),
  'limits',CASE WHEN allowed_value THEN caps ELSE NULL END);
END $body$;
REVOKE ALL ON FUNCTION public.commercial_operational_access(uuid,text)
 FROM PUBLIC,anon,authenticated,service_role;
-- authenticated is only permitted on own tenant (checked inside function).
-- service_role is used by trusted APIs on behalf of anonymous shoppers.
GRANT EXECUTE ON FUNCTION public.commercial_operational_access(uuid,text)
 TO authenticated,service_role;
COMMIT;

-- Review gate: a production service must NEVER grant access using this adapter
-- before Adão 01..03 and verified paid/grant evidence have been installed.
-- Category/variation limits are intentionally absent: Adão hasn't priced or
-- published those capacities. Existing format hard caps are *not* commercial tiers.

  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  IF (state->'limits'->>'products')::numeric NOT BETWEEN 1 AND 2147483647
    OR (state->'limits'->>'photos_per_product')::numeric NOT BETWEEN 1 AND 2147483647
  THEN RAISE EXCEPTION 'COMMERCIAL_LIMIT_UNAVAILABLE' USING errcode='42501'; END IF;
  caps:=jsonb_build_object(
   'maxProducts',(state->'limits'->>'products')::integer,
   'maxPhotosPerProduct',(state->'limits'->>'photos_per_product')::integer
  );
 END IF;
 RETURN jsonb_build_object(
  'version',1,'storeId',shop,'operation',operation,
  'allowed',allowed_value,'code',CASE WHEN allowed_value THEN NULL ELSE code_value END,
  'revision',pg_catalog.md5(state::text),
  'limits',CASE WHEN allowed_value THEN caps ELSE NULL END);
END $body$;
REVOKE ALL ON FUNCTION public.commercial_operational_access(uuid,text)
 FROM PUBLIC,anon,authenticated,service_role;
-- authenticated is only permitted on own tenant (checked inside function).
-- service_role is used by trusted APIs on behalf of anonymous shoppers.
GRANT EXECUTE ON FUNCTION public.commercial_operational_access(uuid,text)
 TO authenticated,service_role;
COMMIT;

-- Review gate: a production service must NEVER grant access using this adapter
-- before Adão 01..03 and verified paid/grant evidence have been installed.
-- Category/variation limits are intentionally absent: Adão hasn't priced or
-- published those capacities. Existing format hard caps are *not* commercial tiers.
