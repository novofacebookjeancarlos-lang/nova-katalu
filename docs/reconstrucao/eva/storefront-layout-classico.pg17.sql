-- E1: normalize the existing 'geral' storefronts to 'classico' and
-- reject obsolete selectable layouts. Preparation only: NOT APPLIED TO PRODUCTION.
-- Preconditions: current canonical PostgreSQL 17 functions and no active
-- storefront with a legacy layout other than 'geral'. All JSON fields other
-- than layoutId are checked for byte-equivalent JSONB serialization.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- A transaction-scoped integrity snapshot (hashes only; no customer data copied).
CREATE TEMP TABLE _e1_layout_integrity ON COMMIT DROP AS
SELECT id,
       md5(coalesce((draft - 'layoutId')::text, '<sql-null>')) AS draft_other,
       md5(coalesce((published - 'layoutId')::text, '<sql-null>')) AS published_other,
       draft->>'layoutId' = 'geral' AS draft_legacy,
       published->>'layoutId' = 'geral' AS published_legacy
FROM public.stores
WHERE draft->>'layoutId' = 'geral' OR published->>'layoutId' = 'geral';

DO $guard$
DECLARE
  options_def text;
  theme_def text;
  original_list constant text := '''geral'',''colecoes'',''fitness'',''sneakers'',''rituais'',''classico''';
  new_list constant text := '''colecoes'',''classico''';
BEGIN
  -- Stop rather than silently remap a legacy specialty storefront.
  IF EXISTS (
    SELECT 1 FROM public.stores
    WHERE (draft->>'layoutId' IS NOT NULL AND draft->>'layoutId' NOT IN ('geral','colecoes','classico'))
       OR (published->>'layoutId' IS NOT NULL AND published->>'layoutId' NOT IN ('geral','colecoes','classico'))
  ) THEN
    RAISE EXCEPTION 'E1_UNREVIEWED_LEGACY_LAYOUT';
  END IF;

  options_def := pg_get_functiondef('public.normalize_storefront_layout_options(jsonb)'::regprocedure);
  theme_def := pg_get_functiondef('public.normalize_storefront_theme(jsonb,text)'::regprocedure);
  IF strpos(options_def, 'array[' || original_list || ']') = 0
     OR strpos(theme_def, 'in (' || original_list || ')') = 0
     OR strpos(theme_def, 'else ''geral'' end') = 0 THEN
    RAISE EXCEPTION 'E1_FUNCTION_BASELINE_DIVERGED';
  END IF;

  -- Rewrite the existing two functions, without creating a parallel normalizer.
  EXECUTE replace(options_def, 'array[' || original_list || ']', 'array[' || new_list || ']');
  theme_def := replace(theme_def, 'in (' || original_list || ')', 'in (' || new_list || ')');
  theme_def := replace(theme_def, 'else ''geral'' end', 'else ''classico'' end');
  EXECUTE theme_def;
END;
$guard$;

-- The existing BEFORE UPDATE trigger continues to validate the data.
-- Never DISABLE TRIGGER or session_replication_role; only six layout values
-- are expected to change on the current production snapshot.
-- Rows with a published legacy theme must update the published column so
-- the existing google_feed_store trigger can record a content change.
UPDATE public.stores
SET draft = CASE WHEN draft->>'layoutId' = 'geral'
                 THEN jsonb_set(draft, '{layoutId}', '"classico"'::jsonb, false)
                 ELSE draft END,
    published = jsonb_set(published, '{layoutId}', '"classico"'::jsonb, false)
WHERE published->>'layoutId' = 'geral';

-- Other legacy drafts are changed without touching published, avoiding
-- unnecessary feed-dirty events on draft-only updates.
UPDATE public.stores
SET draft = jsonb_set(draft, '{layoutId}', '"classico"'::jsonb, false)
WHERE draft->>'layoutId' = 'geral';

DO $verify$
BEGIN
  IF EXISTS (
    SELECT 1 FROM _e1_layout_integrity b JOIN public.stores s USING(id)
    WHERE md5(coalesce((s.draft - 'layoutId')::text, '<sql-null>')) IS DISTINCT FROM b.draft_other
       OR md5(coalesce((s.published - 'layoutId')::text, '<sql-null>')) IS DISTINCT FROM b.published_other
       OR (b.draft_legacy AND s.draft->>'layoutId' IS DISTINCT FROM 'classico')
       OR (b.published_legacy AND s.published->>'layoutId' IS DISTINCT FROM 'classico')
  ) THEN
    RAISE EXCEPTION 'E1_JSON_PRESERVATION_FAILED';
  END IF;
  IF EXISTS (SELECT 1 FROM public.stores
             WHERE draft->>'layoutId' = 'geral' OR published->>'layoutId' = 'geral') THEN
    RAISE EXCEPTION 'E1_LEGACY_LAYOUT_REMAINS';
  END IF;
  IF public.normalize_storefront_theme('{"layoutId":"fitness"}'::jsonb, 'catalog')->>'layoutId' IS DISTINCT FROM 'classico'
     OR public.normalize_storefront_theme('{"layoutId":"colecoes"}'::jsonb, 'catalog')->>'layoutId' IS DISTINCT FROM 'colecoes'
     OR public.normalize_storefront_theme('{"layoutId":"desconhecido"}'::jsonb, 'catalog')->>'layoutId' IS DISTINCT FROM 'classico'
     OR public.normalize_storefront_layout_options('{"fitness":{"columns":4},"colecoes":{"columns":3},"classico":{"columns":5}}'::jsonb)
        ? 'fitness' THEN
    RAISE EXCEPTION 'E1_NORMALIZER_VERIFICATION_FAILED';
  END IF;
END;
$verify$;
COMMIT;
