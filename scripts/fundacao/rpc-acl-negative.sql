-- Read-only privilege matrix + isolated invocation probes, no provider calls.
-- Use ONLY in disposable test database. Every probe rolls back its subtransaction.
CREATE TEMP TABLE eva_rpc_results(sig text,role_name text,access text,outcome text);
DO $$
DECLARE r record; who text; stmt text; ok boolean; detail text;
BEGIN
 FOR r IN SELECT p.oid,p.proname,n.nspname,pg_get_function_identity_arguments(p.oid) args,
   pg_catalog.oidvectortypes(p.proargtypes) types,p.proargtypes, p.pronargs
   FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE p.prosecdef AND p.prokind='f' AND n.nspname IN ('public','control_private','personalized_private','legal_private','billing_private','commercial_private')
   ORDER BY n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)
 LOOP
  FOR who IN SELECT unnest(ARRAY['anon','authenticated']) LOOP
   ok:=has_schema_privilege(who,r.nspname,'USAGE') AND has_function_privilege(who,r.oid,'EXECUTE');
   IF NOT ok THEN
    INSERT INTO eva_rpc_results VALUES(r.nspname||'.'||r.proname||'('||r.args||')',who,'denied ACL','ACL negative PASS');
   ELSE
    -- Null-argument call, no claims; deny/return-null/exception distinguished. A success
    -- can be expected public data/marker or an issue; do not mark it authorized automatically.
    IF EXISTS(SELECT 1 FROM unnest(r.proargtypes::oid[]) t WHERE t IN (SELECT oid FROM pg_type WHERE typtype='p')) THEN
      INSERT INTO eva_rpc_results VALUES(r.nspname||'.'||r.proname||'('||r.args||')',who,'execute','polymorphic manual');CONTINUE;
    END IF;
    SELECT 'SELECT '||quote_ident(r.nspname)||'.'||quote_ident(r.proname)||'('||
      coalesce(string_agg('NULL::'||format_type(t,null),',' ORDER BY ord),'')||')'
      INTO stmt FROM unnest(r.proargtypes::oid[]) WITH ORDINALITY t(t,ord);
    BEGIN
      PERFORM set_config('request.jwt.claim.sub','',true);
      PERFORM set_config('request.jwt.claim.session_id','',true);
      PERFORM set_config('request.jwt.claim.aal','',true);
      EXECUTE 'SET LOCAL ROLE '||quote_ident(who);
      EXECUTE stmt;
      RAISE EXCEPTION USING ERRCODE='P7701',MESSAGE='eva rollback successful invocation';
    EXCEPTION WHEN OTHERS THEN
      detail:=SQLSTATE;
    END;
    EXECUTE 'RESET ROLE';
    INSERT INTO eva_rpc_results VALUES(r.nspname||'.'||r.proname||'('||r.args||')',who,'execute',CASE detail WHEN 'P7701' THEN 'returned; manual review' WHEN '42501' THEN 'permission denied' ELSE 'error '||detail||'; manual review' END);
   END IF;
  END LOOP;
 END LOOP;
END $$;
SELECT role_name,access,outcome,count(*) FROM eva_rpc_results GROUP BY 1,2,3 ORDER BY 1,2,3;
SELECT sig,role_name,outcome FROM eva_rpc_results WHERE access='execute' ORDER BY sig,role_name;
