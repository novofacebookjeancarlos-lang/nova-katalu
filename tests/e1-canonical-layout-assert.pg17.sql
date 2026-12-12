-- PG17 synthetic-only acceptance of PR #171 canonical layout migration.
DO $test$
DECLARE changed_drafts integer; changed_published integer;
BEGIN
 SELECT count(*) INTO changed_drafts
 FROM fixture_before b JOIN public.stores s USING(id)
 WHERE b.draft->>'layoutId'='geral' AND s.draft->>'layoutId'='classico';
 SELECT count(*) INTO changed_published
 FROM fixture_before b JOIN public.stores s USING(id)
 WHERE b.published->>'layoutId'='geral' AND s.published->>'layoutId'='classico';
 IF changed_drafts <> 5 OR changed_published <> 1
 THEN RAISE EXCEPTION 'E1_WRONG_GENERAL_CONVERSION: %/%',changed_drafts,changed_published; END IF;
 IF EXISTS(
  SELECT 1 FROM fixture_before b JOIN public.stores s USING(id)
  WHERE (b.draft - 'layoutId' - 'settingsByLayout') IS DISTINCT FROM
        (s.draft - 'layoutId' - 'settingsByLayout')
     OR (b.published - 'layoutId' - 'settingsByLayout') IS DISTINCT FROM
        (s.published - 'layoutId' - 'settingsByLayout')
 ) THEN RAISE EXCEPTION 'E1_UNRELATED_JSON_MODIFIED'; END IF;
 IF EXISTS(
  SELECT 1 FROM fixture_before b JOIN public.stores s USING(id)
  WHERE (b.draft->>'layoutId'='classico' AND s.draft IS DISTINCT FROM b.draft)
     OR (b.published->>'layoutId'='classico' AND
         b.draft->>'layoutId'='classico' AND s.published IS DISTINCT FROM b.published)
 ) THEN RAISE EXCEPTION 'E1_EXISTING_CLASSICO_MODIFIED'; END IF;
 IF EXISTS(
  SELECT 1 FROM fixture_before b JOIN public.stores s USING(id)
  WHERE s.draft_revision IS DISTINCT FROM
    (CASE WHEN b.draft->>'layoutId' IN ('geral','fitness') THEN 1 ELSE 0 END)
 ) THEN RAISE EXCEPTION 'E1_DRAFT_REVISION_WRONG'; END IF;
 IF (SELECT count(*) FROM fixture_before b JOIN public.stores s USING(id)
     WHERE b.draft->>'layoutId'='fitness' AND s.draft->>'layoutId'='classico'
       AND s.draft#>>'{settingsByLayout,classico,columns}'='3') <> 1
 THEN RAISE EXCEPTION 'E1_LEGACY_OPTIONS_NOT_PRESERVED'; END IF;
 IF (SELECT count(*) FROM public.stores)<>10 OR
    (SELECT count(*) FROM public.stores WHERE draft->>'layoutId'='classico')<>10 OR
    (SELECT count(*) FROM public.stores WHERE published->>'layoutId'='classico')<>4
 THEN RAISE EXCEPTION 'E1_LAYOUT_COUNTS_INVALID'; END IF;
 IF public.normalize_storefront_theme('{"layoutId":"fitness"}'::jsonb,'catalog')->>'layoutId'<>'classico'
 OR public.normalize_storefront_theme('{"layoutId":"colecoes"}'::jsonb,'catalog')->>'layoutId'<>'colecoes'
 OR public.normalize_storefront_theme('{}'::jsonb,'catalog')->>'layoutId'<>'classico'
 THEN RAISE EXCEPTION 'E1_NORMALIZATION_INVALID'; END IF;
 RAISE NOTICE 'E1 PG17 PASS: 5 draft and 1 published geral migrated, old classico intact, specialty options moved, revision bumped, other JSON preserved';
END $test$;
