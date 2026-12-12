-- Inventory only; run with a read-only connection and keep output private.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '20s';
SELECT n.nspname AS schema,c.relname AS object,c.relkind,c.relrowsecurity,c.relforcerowsecurity,
 has_schema_privilege('anon',n.oid,'USAGE') AS anon_schema_usage,
 has_schema_privilege('authenticated',n.oid,'USAGE') AS auth_schema_usage,
 has_table_privilege('anon',c.oid,'SELECT') AS anon_read,
 has_table_privilege('authenticated',c.oid,'SELECT') AS auth_read,
 has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE') AS auth_any_write
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname IN ('public','control_private','legal_private','personalized_private','storage','auth')
AND c.relkind IN ('r','p','v','m') ORDER BY 1,2;
SELECT schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check FROM pg_policies
WHERE schemaname IN ('public','control_private','legal_private','personalized_private','storage','auth') ORDER BY 1,2,3;
SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) AS args,p.prosecdef,p.proconfig,
 has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute,
 has_function_privilege('authenticated',p.oid,'EXECUTE') AS auth_execute,
 md5(pg_get_functiondef(p.oid)) AS definition_fingerprint
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname IN ('public','control_private','legal_private','personalized_private') AND p.prokind IN ('f','p') ORDER BY 1,2,3;
SELECT n.nspname,c.relname,t.tgname,pg_get_triggerdef(t.oid) FROM pg_trigger t
JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE NOT t.tgisinternal AND n.nspname IN ('public','control_private','legal_private','personalized_private','auth','storage') ORDER BY 1,2,3;
SELECT n.nspname,c.relname,k.conname,pg_get_constraintdef(k.oid) FROM pg_constraint k
JOIN pg_namespace n ON n.oid=k.connamespace LEFT JOIN pg_class c ON c.oid=k.conrelid
WHERE n.nspname IN ('public','control_private','legal_private','personalized_private') ORDER BY 1,2,3;
SELECT schemaname,tablename,indexname,indexdef FROM pg_indexes
WHERE schemaname IN ('public','control_private','legal_private','personalized_private') ORDER BY 1,2,3;
SELECT schemaname,viewname,md5(definition) AS definition_fingerprint FROM pg_views
WHERE schemaname IN ('public','control_private','legal_private','personalized_private') ORDER BY 1,2;
SELECT table_schema,table_name,grantee,privilege_type FROM information_schema.role_table_grants
WHERE table_schema IN ('public','control_private','legal_private','personalized_private') ORDER BY 1,2,3,4;
SELECT version,name,cardinality(statements) AS statement_count,md5(array_to_string(statements,E'\n')) AS recorded_fingerprint
FROM supabase_migrations.schema_migrations ORDER BY version;
ROLLBACK;
