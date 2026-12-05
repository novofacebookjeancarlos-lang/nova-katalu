-- Run after the complete coordinated schema, before synthetic scenario data.
DO $checks$
DECLARE bad text;
BEGIN
 SELECT string_agg(n.nspname||'.'||c.relname,', ' ORDER BY n.nspname,c.relname) INTO bad
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE c.relkind IN ('r','p') AND n.nspname='public' AND NOT c.relrowsecurity
 AND (has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE')
   OR has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE'));
 IF bad IS NOT NULL THEN RAISE EXCEPTION 'EXPOSED_TABLE_WITHOUT_RLS: %',bad; END IF;
 SELECT string_agg(n.nspname||'.'||c.relname,', ' ORDER BY n.nspname,c.relname) INTO bad
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE c.relkind IN ('r','p') AND n.nspname ~ '_private$'
 AND (has_table_privilege('anon',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE')
   OR has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE'));
 IF bad IS NOT NULL THEN RAISE EXCEPTION 'BROWSER_PRIVATE_WRITE: %',bad; END IF;
 SELECT string_agg(n.nspname||'.'||p.proname,', ' ORDER BY n.nspname,p.proname) INTO bad
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE p.prosecdef AND (n.nspname='public' OR n.nspname ~ '_private$')
 AND (p.proconfig IS NULL OR NOT EXISTS(SELECT 1 FROM unnest(p.proconfig) AS cfg WHERE cfg IN ('search_path=""','search_path=')));
 IF bad IS NOT NULL THEN RAISE EXCEPTION 'PRIVILEGED_UNPINNED_SEARCH_PATH: %',bad; END IF;
 SELECT string_agg(n.nspname||'.'||k.conname,', ' ORDER BY n.nspname,k.conname) INTO bad
 FROM pg_constraint k JOIN pg_namespace n ON n.oid=k.connamespace
 WHERE (n.nspname='public' OR n.nspname ~ '_private$') AND NOT k.convalidated;
 IF bad IS NOT NULL THEN RAISE EXCEPTION 'UNVALIDATED_APP_CONSTRAINT: %',bad; END IF;
END $checks$;
