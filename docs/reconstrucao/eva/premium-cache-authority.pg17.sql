-- Review-only candidate. Replace the existing RPCs; no new table, grant or authority.
-- All commercial rights come from commercial_private.rights. Cache validity is
-- deliberately conservative: at most 20 minutes, never past the next business day.
-- The current rights authority evaluates entitlement at São Paulo calendar-day precision.
CREATE OR REPLACE FUNCTION public.custom_domain_route_snapshot(shop uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
 WITH source AS MATERIALIZED (
  SELECT d.hostname,s.slug,s.id,d.detached_at,d.cloudflare_id,d.hostname_status,
    d.ssl_status,d.dns_ready,d.dns_checked_at,s.published,
    commercial_private.rights(s.id) AS rights
  FROM public.store_custom_domains d JOIN public.stores s ON s.id=d.store_id
  WHERE d.store_id=shop
 ), decision AS (
  SELECT *,coalesce(detached_at IS NULL AND cloudflare_id IS NOT NULL
    AND hostname_status='active' AND ssl_status='active' AND dns_ready
    AND dns_checked_at>now()-interval '24 hours' AND published IS NOT NULL
    AND (rights->>'allowed')::boolean AND (rights->>'publicAllowed')::boolean
    AND rights->'services' ? 'custom_domain',false) AS active
  FROM source
 )
 SELECT jsonb_build_object('host',hostname,'slug',slug,'storeId',id,'active',active,
   'validUntil',CASE WHEN active THEN least(now()+interval '20 minutes',
     (date_trunc('day',now() AT TIME ZONE 'America/Sao_Paulo')+interval '1 day')
        AT TIME ZONE 'America/Sao_Paulo',dns_checked_at+interval '24 hours')
     ELSE now() END)
 FROM decision
$function$;

CREATE OR REPLACE FUNCTION public.google_feed_access(shop uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
 WITH source AS MATERIALIZED (
  SELECT f.enabled,f.revision,f.token,f.verified_host,s.slug,s.published,s.sales_mode,
    commercial_private.rights(s.id) AS rights,
    public.custom_domain_route_snapshot(s.id) AS domain,
    EXISTS(SELECT 1 FROM public.storefront_checkout_runtime r
      JOIN public.commerce_connections c ON c.store_id=s.id AND c.provider='mercadopago'
        AND c.environment=r.environment WHERE r.singleton AND r.enabled) AS checkout_connected
  FROM public.google_feed_settings f JOIN public.stores s ON s.id=f.store_id
  WHERE f.store_id=shop
 ), decision AS (
  SELECT *,coalesce(enabled AND published IS NOT NULL AND sales_mode='storefront'
    AND (rights->>'allowed')::boolean AND (rights->>'publicAllowed')::boolean
    AND rights->>'mode'='storefront' AND rights->'services' ? 'google_shopping'
    AND checkout_connected,false) AS allowed,
    coalesce((domain->>'active')::boolean,false) AS custom_host
  FROM source
 )
 SELECT jsonb_build_object('allowed',allowed,
   'host',CASE WHEN custom_host THEN domain->>'host' ELSE slug||'.kataluu.com.br' END,
   'revision',revision,'token',token,'verifiedHost',verified_host,
   'validUntil',CASE WHEN allowed THEN least(now()+interval '20 minutes',
     (date_trunc('day',now() AT TIME ZONE 'America/Sao_Paulo')+interval '1 day')
        AT TIME ZONE 'America/Sao_Paulo',
     CASE WHEN custom_host THEN (domain->>'validUntil')::timestamptz END)
     ELSE now() END)
 FROM decision
$function$;
