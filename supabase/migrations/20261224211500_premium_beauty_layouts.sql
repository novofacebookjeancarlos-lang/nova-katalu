BEGIN;
SET LOCAL lock_timeout='5s';
-- Expand existing layout identifiers only; preserve every authorization predicate,
-- SECURITY DEFINER attribute, ACL and media check. No merchant rows are updated.
DO $layout$
DECLARE fn regprocedure; definition text; old_list text; new_list text;
BEGIN
 FOR fn,old_list,new_list IN
 SELECT 'public.normalize_storefront_theme(jsonb,text)'::regprocedure,
  '(''colecoes'',''classico'',''vitrine2'',''premium-masculino'',''premium-showroom'')',
  '(''colecoes'',''classico'',''vitrine2'',''premium-masculino'',''premium-showroom'',''premium-cosmeticos'',''premium-perfumaria'')'
 UNION ALL SELECT 'public.normalize_storefront_layout_options(jsonb)'::regprocedure,
  'array[''colecoes'',''classico'',''vitrine2'',''premium-masculino'',''premium-showroom'']',
  'array[''colecoes'',''classico'',''vitrine2'',''premium-masculino'',''premium-showroom'',''premium-cosmeticos'',''premium-perfumaria'']'
 UNION ALL SELECT 'public.normalize_storefront_layout_options(jsonb)'::regprocedure,
  'id in (''premium-masculino'',''premium-showroom'')',
  'id in (''premium-masculino'',''premium-showroom'',''premium-cosmeticos'',''premium-perfumaria'')'
 UNION ALL SELECT 'public.public_media_reference_allowed(uuid,text)'::regprocedure,
  '(''classico'',''colecoes'',''vitrine2'',''premium-masculino'',''premium-showroom'')',
  '(''classico'',''colecoes'',''vitrine2'',''premium-masculino'',''premium-showroom'',''premium-cosmeticos'',''premium-perfumaria'')'
 UNION ALL SELECT 'public.public_media_reference_allowed_indexed(uuid,text)'::regprocedure,
  '(''classico'',''colecoes'',''vitrine2'',''premium-masculino'',''premium-showroom'')',
  '(''classico'',''colecoes'',''vitrine2'',''premium-masculino'',''premium-showroom'',''premium-cosmeticos'',''premium-perfumaria'')'
 LOOP
  definition:=pg_get_functiondef(fn);
  IF strpos(definition,new_list)>0 THEN CONTINUE; END IF;
  IF strpos(definition,old_list)=0 THEN RAISE EXCEPTION 'BEAUTY_LAYOUT_BASE_CHANGED: %',fn; END IF;
  EXECUTE replace(definition,old_list,new_list);
 END LOOP;
END $layout$;
DO $verify$
DECLARE id text; mode text; normalized jsonb;
BEGIN
 FOREACH mode IN ARRAY ARRAY['catalog','storefront'] LOOP
  FOREACH id IN ARRAY ARRAY['classico','colecoes','vitrine2','premium-masculino','premium-showroom','premium-cosmeticos','premium-perfumaria'] LOOP
   normalized:=public.normalize_storefront_theme(jsonb_build_object('layoutId',id,'settingsByLayout',jsonb_build_object(id,jsonb_build_object('columns',3,'premiumHomeProductIds',jsonb_build_array('10000000-0000-0000-0000-000000000001')))),mode);
   IF normalized->>'layoutId' IS DISTINCT FROM id OR normalized#>>ARRAY['settingsByLayout',id,'columns'] IS DISTINCT FROM '3' THEN
    RAISE EXCEPTION 'BEAUTY_LAYOUT_ROUNDTRIP_FAILED % %',id,mode;
   END IF;
   IF id IN ('premium-masculino','premium-showroom','premium-cosmeticos','premium-perfumaria') AND normalized#>ARRAY['settingsByLayout',id,'premiumHomeProductIds'] IS DISTINCT FROM '["10000000-0000-0000-0000-000000000001"]'::jsonb THEN
    RAISE EXCEPTION 'BEAUTY_LAYOUT_CURATION_FAILED % %',id,mode;
   END IF;
  END LOOP;
 END LOOP;
 IF public.normalize_storefront_theme('{"layoutId":"unknown"}'::jsonb,'catalog')->>'layoutId' IS DISTINCT FROM 'classico' THEN
  RAISE EXCEPTION 'LAYOUT_FALLBACK_CHANGED';
 END IF;
END $verify$;
COMMIT;
