-- Real PostgreSQL authorization; fixtures for sessions, independent real GoTrue job proves claim linkage.
BEGIN;
DO $$
DECLARE admin uuid:='e0000000-0000-4000-8000-000000000911'; factor uuid:='e0000000-0000-4000-8000-000000000912'; sess uuid:='e0000000-0000-4000-8000-000000000913'; exp bigint:=extract(epoch from now()+interval '1 hour')::bigint;
BEGIN
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(admin,'control-proof@example.invalid',now());
 INSERT INTO public.platform_admins(user_id) VALUES(admin);
 INSERT INTO auth.mfa_factors(id,user_id,factor_type,status) VALUES(factor,admin,'totp','verified');
 INSERT INTO auth.sessions(id,user_id,aal,not_after,factor_id) VALUES(sess,admin,'aal1',now()+interval '1 hour',factor);
 BEGIN
  PERFORM public.commercial_control_catalog_verified(admin,sess,exp);
  RAISE EXCEPTION 'AAL1_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;

 -- Every wrapper must reject weak sessions before even validating its payload.
 -- Invalid payloads deliberately distinguish the authorization check from business validation.
 BEGIN PERFORM public.commercial_control_define_offer_verified(admin,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,sess,exp); RAISE EXCEPTION 'AAL1_DEFINE_ACCEPTED'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.commercial_control_publish_price_verified(admin,NULL,NULL,NULL,NULL,NULL,sess,exp); RAISE EXCEPTION 'AAL1_PRICE_ACCEPTED'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.commercial_control_availability_verified(admin,NULL,NULL,NULL,sess,exp); RAISE EXCEPTION 'AAL1_AVAILABILITY_ACCEPTED'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.commercial_control_grant_verified(admin,NULL,NULL,NULL,NULL,NULL,NULL,sess,exp); RAISE EXCEPTION 'AAL1_GRANT_ACCEPTED'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.commercial_control_revoke_grant_verified(admin,NULL,NULL,NULL,sess,exp); RAISE EXCEPTION 'AAL1_REVOKE_ACCEPTED'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.commercial_control_store_snapshot_verified(admin,NULL,sess,exp); RAISE EXCEPTION 'AAL1_SNAPSHOT_ACCEPTED'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE auth.sessions SET aal='aal2' WHERE id=sess;
 IF jsonb_array_length(public.commercial_control_catalog_verified(admin,sess,exp))<2 THEN RAISE EXCEPTION 'AAL2_CATALOG_DENIED';END IF;
 PERFORM public.commercial_control_define_offer_verified(admin,'service.ai.usage','Uso de IA','consumption','any',0,0,'ai_usage','{}',1,NULL,'available',sess,exp);
 BEGIN
  PERFORM public.commercial_control_define_offer_verified(admin,'service.ai.usage','Uso de IA','consumption','any',0,0,'ai_usage','{}',1,NULL,'paused',sess,0);
  RAISE EXCEPTION 'EXPIRED_ADMIN_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 DELETE FROM auth.sessions WHERE id=sess;
 BEGIN
  PERFORM public.commercial_control_catalog_verified(admin,sess,exp);
  RAISE EXCEPTION 'REVOKED_SESSION_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF (SELECT status FROM commercial_private.offer_definitions WHERE code='service.ai.usage')<>'available' THEN RAISE EXCEPTION 'DENIED_WRITE_MUTATED';END IF;
END $$;
DO $$
DECLARE f record;
BEGIN
 FOR f IN SELECT oid,proname FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'commercial_control_%' LOOP
  IF has_function_privilege('anon',f.oid,'EXECUTE') OR has_function_privilege('authenticated',f.oid,'EXECUTE') OR (f.proname NOT LIKE '%_verified' AND has_function_privilege('service_role',f.oid,'EXECUTE')) THEN RAISE EXCEPTION 'CONTROL_RPC_GRANT %',f.proname;END IF;
 END LOOP;
 RAISE NOTICE 'PASS live SQL MFA check, expiry and session revocation, no direct commercial admin RPC';
END $$;
ROLLBACK;
