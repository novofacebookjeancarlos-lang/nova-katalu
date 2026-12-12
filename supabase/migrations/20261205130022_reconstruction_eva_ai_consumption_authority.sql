-- Expose non-recurring consumption availability. Eligibility and wallet are Roberto's canonical functions.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION public.commercial_catalog(shop uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'code',d.code,'name',d.display_name,'kind',d.kind,'mode',d.sales_mode,
  'products',d.product_units,'photosPerProduct',d.photo_units,
  'service',d.service_key,'dependencies',to_jsonb(d.dependencies),
  'maxQuantity',d.max_item_quantity,'private',d.private_store_id IS NOT NULL,
  'offerId',o.id,'version',o.price_version,'monthlyUnitCents',o.unit_cents,
  'state',case WHEN d.kind='consumption' AND d.status='available' THEN 'available'
    WHEN d.status='available' AND a.sales_enabled AND a.feature_enabled
    AND o.id IS NOT NULL THEN 'available'
    WHEN d.status='draft' THEN 'unpriced'
    ELSE 'paused' END
 ) ORDER BY d.code),'[]'::jsonb)
 FROM commercial_private.offer_definitions d
 LEFT JOIN commercial_private.offer_availability a ON a.service_code=d.code
 LEFT JOIN commercial_private.offers o ON o.id=a.current_offer_id
 WHERE d.private_store_id IS NULL OR (shop IS NOT NULL AND d.private_store_id=shop)
$$;
REVOKE ALL ON FUNCTION public.commercial_catalog(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_catalog(uuid) TO service_role;

COMMIT;
