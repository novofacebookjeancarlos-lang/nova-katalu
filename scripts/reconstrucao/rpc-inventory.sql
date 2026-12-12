SET search_path=pg_catalog;
SELECT p.proname,pg_get_function_identity_arguments(p.oid),
 has_function_privilege('anon',p.oid,'EXECUTE'),
 has_function_privilege('authenticated',p.oid,'EXECUTE'),
 has_function_privilege('service_role',p.oid,'EXECUTE')
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.prokind='f'
ORDER BY p.proname COLLATE "C",pg_get_function_identity_arguments(p.oid) COLLATE "C";
