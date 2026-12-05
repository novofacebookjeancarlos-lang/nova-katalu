-- Read-only metadata: all installed application privileged signatures, grants and source hashes
-- (no row data, credentials or production connection).
SET search_path = pg_catalog;
SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),
  pg_get_userbyid(p.proowner),coalesce(array_to_string(p.proconfig,','),''),
  has_function_privilege('anon',p.oid,'EXECUTE'),
  has_function_privilege('authenticated',p.oid,'EXECUTE'),
  has_function_privilege('service_role',p.oid,'EXECUTE'),
  encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE p.prosecdef AND n.nspname NOT IN ('pg_catalog','information_schema','auth','storage','extensions','eva_isolated') AND n.nspname NOT LIKE 'pg_%'
ORDER BY n.nspname COLLATE "C",p.proname COLLATE "C",pg_get_function_identity_arguments(p.oid) COLLATE "C";
