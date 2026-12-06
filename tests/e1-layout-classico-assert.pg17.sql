-- Post-migration assertions against a cloned synthetic PostgreSQL 17 dataset.
DO $test$
DECLARE
  converted_drafts integer;
  converted_published integer;
BEGIN
 SELECT count(*) INTO converted_drafts
 FROM fixture_before b JOIN public.stores s USING(id)
 WHERE b.draft->>'layoutId'='geral' AND s.draft->>'layoutId'='classico';
 SELECT count(*) INTO converted_published
 FROM fixture_before b JOIN public.stores s USING(id)
 WHERE b.published->>'layoutId'='geral' AND s.published->>'layoutId'='classico';
 IF converted_drafts<>5 OR converted_published<>1
 THEN RAISE EXCEPTION 'E1_EXPECTED_SIX_VALUES_CONVERTED: %/%',converted_drafts,converted_published; END IF;
 IF EXISTS (
    SELECT 1 FROM fixture_before b JOIN public.stores s USING(id)
    WHERE (b.draft - 'layoutId') IS DISTINCT FROM (s.draft - 'layoutId')
      OR (b.published - 'layoutId') IS DISTINCT FROM (s.published - 'layoutId')
      OR (b.draft->>'layoutId'='classico' AND s.draft IS DISTINCT FROM b.draft)
      OR (b.published->>'layoutId'='classico' AND s.published IS DISTINCT FROM b.published)
 ) THEN RAISE EXCEPTION 'E1_UNRELATED_JSON_CHANGED'; END IF;
 IF (SELECT count(*) FROM public.stores)<>9
 OR (SELECT count(*) FROM public.stores WHERE draft->>'layoutId'='classico')<>9
 OR (SELECT count(*) FROM public.stores WHERE published->>'layoutId'='classico')<>4
 THEN RAISE EXCEPTION 'E1_ROW_COUNT_OR_LAYOUT_INVALID'; END IF;
 IF public.normalize_storefront_theme('{"layoutId":"sneakers"}'::jsonb,'catalog')->>'layoutId'<>'classico'
    OR public.normalize_storefront_theme('{"layoutId":"colecoes"}'::jsonb,'catalog')->>'layoutId'<>'colecoes'
    OR public.normalize_storefront_layout_options('{"fitness":{"columns":3},"colecoes":{"columns":4}}'::jsonb)?'fitness'
 THEN RAISE EXCEPTION 'E1_ONLY_TWO_LAYOUTS'; END IF;
 RAISE NOTICE 'E1 PG17 PASS: five drafts and one published converted; 7 existing classico values unchanged; all unrelated JSON fields preserved';
END $test$;
