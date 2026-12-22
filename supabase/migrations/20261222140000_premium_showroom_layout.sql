BEGIN;
-- Expand only the existing layout allowlists. No change to ownership, billing,
-- publication, or media key validation; no updates to existing stores.
DO $patch$
DECLARE
 fn regprocedure;
 definition text;
 marker text;
 replacement text;
BEGIN
 FOR fn,marker,replacement IN
 SELECT 'public.normalize_storefront_theme(jsonb,text)'::regprocedure,
        '(''colecoes'',''classico'',''vitrine2'',''premium-masculino'')',
        '(''colecoes'',''classico'',''vitrine2'',''premium-masculino'',''premium-showroom'')'
 UNION ALL SELECT 'public.normalize_storefront_layout_options(jsonb)'::regprocedure,
        'array[''colecoes'',''classico'',''vitrine2'',''premium-masculino'']',
        'array[''colecoes'',''classico'',''vitrine2'',''premium-masculino'',''premium-showroom'']'
 UNION ALL SELECT 'public.public_media_reference_allowed(uuid,text)'::regprocedure,
        '(''classico'',''colecoes'',''vitrine2'',''premium-masculino'')',
        '(''classico'',''colecoes'',''vitrine2'',''premium-masculino'',''premium-showroom'')'
 UNION ALL SELECT 'public.public_media_reference_allowed_indexed(uuid,text)'::regprocedure,
        '(''classico'',''colecoes'',''vitrine2'',''premium-masculino'')',
        '(''classico'',''colecoes'',''vitrine2'',''premium-masculino'',''premium-showroom'')'
 UNION ALL SELECT 'public.public_catalog_window(text,integer,text,text,uuid,uuid[],uuid[])'::regprocedure,
        'v_theme->>''layoutId''=''premium-masculino''',
        'v_theme->>''layoutId'' in (''premium-masculino'',''premium-showroom'')'
 LOOP
  definition := pg_get_functiondef(fn);
  IF strpos(definition,marker)=0 THEN
   RAISE EXCEPTION 'PREMIUM_LAYOUT_ALLOWLIST_NOT_FOUND: %',fn;
  END IF;
  EXECUTE replace(definition,marker,replacement);
 END LOOP;
END $patch$;
DO $verify$
DECLARE id text; mode text; normalized jsonb;
BEGIN
 FOREACH mode IN ARRAY ARRAY['catalog','storefront'] LOOP
  FOREACH id IN ARRAY ARRAY['classico','colecoes','vitrine2','premium-masculino','premium-showroom'] LOOP
   normalized:=public.normalize_storefront_theme(jsonb_build_object('layoutId',id,'settingsByLayout',jsonb_build_object(id,jsonb_build_object('columns',3))),mode);
   IF normalized->>'layoutId' IS DISTINCT FROM id OR normalized#>>ARRAY['settingsByLayout',id,'columns'] IS DISTINCT FROM '3' THEN
    RAISE EXCEPTION 'PREMIUM_LAYOUT_ROUNDTRIP_FAILED % %',id,mode;
   END IF;
  END LOOP;
 END LOOP;
 IF public.normalize_storefront_theme('{"layoutId":"unknown"}'::jsonb,'catalog')->>'layoutId' IS DISTINCT FROM 'classico' THEN
  RAISE EXCEPTION 'LAYOUT_FALLBACK_CHANGED';
 END IF;
END $verify$;
COMMIT;
