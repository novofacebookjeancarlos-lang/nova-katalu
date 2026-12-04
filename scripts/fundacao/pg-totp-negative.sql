SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',false);
SELECT set_config('request.jwt.claim.session_id','60000000-0000-4000-8000-000000000003',false);
SELECT set_config('request.jwt.claim.aal','aal2',false);
SELECT set_config('request.jwt.claim.exp',(extract(epoch from now())::bigint+3600)::text,false);
DO $$ BEGIN IF public.is_platform_admin() IS DISTINCT FROM true THEN RAISE EXCEPTION 'valid TOTP session denied'; END IF; END $$;
SELECT set_config('request.jwt.claim.aal','',false);
DO $$ BEGIN IF public.is_platform_admin() IS DISTINCT FROM false THEN RAISE EXCEPTION 'missing AAL did not deny'; END IF; END $$;
SELECT set_config('request.jwt.claim.aal','aal2',false);
SELECT set_config('request.jwt.claim.session_id','malformed',false);
DO $$ BEGIN IF public.is_platform_admin() IS DISTINCT FROM false THEN RAISE EXCEPTION 'invalid session claim did not deny'; END IF; END $$;
SELECT set_config('request.jwt.claim.session_id','60000000-0000-4000-8000-000000000003',false);
SELECT set_config('request.jwt.claim.aal','aal1',false);
DO $$ BEGIN IF public.is_platform_admin() THEN RAISE EXCEPTION 'AAL1 allowed'; END IF; END $$;
SELECT set_config('request.jwt.claim.aal','aal2',false);
SELECT set_config('request.jwt.claim.exp','1',false);
DO $$ BEGIN IF public.is_platform_admin() THEN RAISE EXCEPTION 'expired token allowed'; END IF; END $$;
SELECT set_config('request.jwt.claim.exp',(extract(epoch from now())::bigint+3600)::text,false);
RESET ROLE;
UPDATE auth.sessions SET not_after=now()-interval '1 second' WHERE id='60000000-0000-4000-8000-000000000003';
SET ROLE authenticated;
DO $$ BEGIN IF public.is_platform_admin() THEN RAISE EXCEPTION 'expired session allowed'; END IF; END $$;
RESET ROLE;
UPDATE auth.sessions SET not_after=now()+interval '1 hour' WHERE id='60000000-0000-4000-8000-000000000003';
UPDATE auth.mfa_factors SET status='unverified' WHERE id='80000000-0000-4000-8000-000000000003';
SET ROLE authenticated;
DO $$ BEGIN IF public.is_platform_admin() THEN RAISE EXCEPTION 'unverified factor allowed'; END IF; END $$;
RESET ROLE;
UPDATE auth.mfa_factors SET status='verified' WHERE id='80000000-0000-4000-8000-000000000003';
DELETE FROM auth.sessions WHERE id='60000000-0000-4000-8000-000000000003';
SET ROLE authenticated;
DO $$ BEGIN IF public.is_platform_admin() THEN RAISE EXCEPTION 'deleted session allowed'; END IF; END $$;
RESET ROLE;

-- Recreate only the synthetic session to exercise additional administrative state transitions.
INSERT INTO auth.sessions(id,user_id,aal,not_after,factor_id) VALUES ('60000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000003','aal2',now()+interval '1 hour','80000000-0000-4000-8000-000000000003');
UPDATE auth.users SET banned_until=now()+interval '1 hour' WHERE id='10000000-0000-4000-8000-000000000003';
SET ROLE authenticated;
DO $$ BEGIN IF public.is_platform_admin() THEN RAISE EXCEPTION 'banned admin allowed'; END IF; END $$;
RESET ROLE;
UPDATE auth.users SET banned_until=null,deleted_at=now() WHERE id='10000000-0000-4000-8000-000000000003';
SET ROLE authenticated;
DO $$ BEGIN IF public.is_platform_admin() THEN RAISE EXCEPTION 'soft-deleted admin allowed'; END IF; END $$;
RESET ROLE;
UPDATE auth.users SET deleted_at=null,is_anonymous=true WHERE id='10000000-0000-4000-8000-000000000003';
SET ROLE authenticated;
DO $$ BEGIN IF public.is_platform_admin() THEN RAISE EXCEPTION 'anonymous admin allowed'; END IF; END $$;
RESET ROLE;
UPDATE auth.users SET is_anonymous=false WHERE id='10000000-0000-4000-8000-000000000003';
DELETE FROM public.platform_admins WHERE user_id='10000000-0000-4000-8000-000000000003';
SET ROLE authenticated;
DO $$ BEGIN IF public.is_platform_admin() THEN RAISE EXCEPTION 'removed admin allowed'; END IF; END $$;
RESET ROLE;
INSERT INTO public.platform_admins(user_id) VALUES('10000000-0000-4000-8000-000000000003');
SET ROLE authenticated;
DO $$ BEGIN IF NOT public.is_platform_admin() THEN RAISE EXCEPTION 'recovered valid admin denied'; END IF; END $$;
RESET ROLE;


-- Audit integrity: valid admin JWT cannot attest a fabricated outcome via SQL RPC.
SELECT set_config('eva.audit_fixture_run',gen_random_uuid()::text,false);
SET ROLE authenticated;
DO $$ BEGIN
 BEGIN
  PERFORM public.control_account_log('10000000-0000-4000-8000-000000000001','delete','Synthetic forged outcome ' || current_setting('eva.audit_fixture_run'),'completed');
  RAISE EXCEPTION 'browser forged outcome';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.control_account_log_verified('10000000-0000-4000-8000-000000000003','60000000-0000-4000-8000-000000000003',extract(epoch from now())::bigint+3600,'10000000-0000-4000-8000-000000000001','delete','Synthetic forged outcome ' || current_setting('eva.audit_fixture_run'),'completed');
  RAISE EXCEPTION 'browser forged verified outcome';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE service_role;
DO $$
DECLARE actor uuid:='10000000-0000-4000-8000-000000000003';sid uuid:='60000000-0000-4000-8000-000000000003';target uuid:='10000000-0000-4000-8000-000000000001';expiry bigint:=extract(epoch from now())::bigint+3600;
BEGIN
 BEGIN
  PERFORM public.control_account_log_verified(target,sid,expiry,target,'delete','Synthetic forged outcome ' || current_setting('eva.audit_fixture_run'),'completed');
  RAISE EXCEPTION 'other actor accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.control_account_log_verified(actor,sid,1,target,'delete','Synthetic forged outcome ' || current_setting('eva.audit_fixture_run'),'completed');
  RAISE EXCEPTION 'expired proof accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.control_account_log_verified(actor,sid,expiry,target,'edit_name','Synthetic verified audit fixture ' || current_setting('eva.audit_fixture_run'),'requested');
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM control_private.account_operations WHERE reason='Synthetic verified audit fixture ' || current_setting('eva.audit_fixture_run') AND actor_id='10000000-0000-4000-8000-000000000003' AND target_id='10000000-0000-4000-8000-000000000001' AND outcome='requested')<>1
 OR EXISTS(SELECT 1 FROM control_private.account_operations WHERE reason='Synthetic forged outcome ' || current_setting('eva.audit_fixture_run')) THEN RAISE EXCEPTION 'audit attribution mismatch'; END IF;
END $$;

-- Prove the old service-role entry points cannot bypass the session-bound wrappers.
SET ROLE service_role;
DO $$
DECLARE actor uuid:='10000000-0000-4000-8000-000000000003';
        sid uuid:='60000000-0000-4000-8000-000000000003';
        target uuid:='10000000-0000-4000-8000-000000000001';
BEGIN
 IF has_function_privilege(current_user,'public.control_change_admin(uuid,uuid,boolean,text)','EXECUTE')
 OR has_function_privilege(current_user,'public.control_refund_reserve(uuid,text,uuid,int,text)','EXECUTE')
 OR has_function_privilege(current_user,'public.control_refund_update(uuid,text,text)','EXECUTE')
 THEN RAISE EXCEPTION 'legacy service-role grants remain'; END IF;
 BEGIN
  PERFORM public.control_change_admin_verified(actor,sid,1,target,true,'Synthetic expired test');
  RAISE EXCEPTION 'expired service-role proof accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.control_refund_reserve_verified(actor,'60000000-0000-4000-8000-000000000099',extract(epoch from now())::bigint+3600,'synthetic',target,100,'Synthetic test');
  RAISE EXCEPTION 'unrelated service-role session accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.control_refund_update_verified(target,sid,extract(epoch from now())::bigint+3600,'synthetic','confirmed');
  RAISE EXCEPTION 'other actor accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE authenticated;
DO $$ BEGIN
 IF public.unlock_control_code('synthetic') THEN RAISE EXCEPTION 'shared code still accepted'; END IF;
 IF NOT public.control_verified_admin_session() THEN RAISE EXCEPTION 'valid verified session denied'; END IF;
 IF has_function_privilege(current_user,'public.control_change_admin_verified(uuid,uuid,bigint,uuid,boolean,text)','EXECUTE') THEN RAISE EXCEPTION 'browser can invoke service-role wrapper'; END IF;
END $$;
RESET ROLE;
DELETE FROM auth.sessions WHERE id='60000000-0000-4000-8000-000000000003';
SET ROLE service_role;
DO $$ BEGIN
 BEGIN
  PERFORM public.control_refund_update_verified('10000000-0000-4000-8000-000000000003','60000000-0000-4000-8000-000000000003',extract(epoch from now())::bigint+3600,'synthetic','confirmed');
  RAISE EXCEPTION 'revoked session accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

-- Bootstrap must reject stale sessions and cannot recover by creating a second first administrator.
DO $$ BEGIN
 IF has_function_privilege('authenticated','public.control_bootstrap_verified(uuid,uuid,bigint,text)','EXECUTE') THEN RAISE EXCEPTION 'browser bootstrap privilege'; END IF;
END $$;
SET ROLE service_role;
DO $$ BEGIN
 BEGIN
  PERFORM public.control_bootstrap_verified('10000000-0000-4000-8000-000000000003','60000000-0000-4000-8000-000000000003',extract(epoch from now())::bigint+3600,'admin@example.test');
  RAISE EXCEPTION 'revoked bootstrap accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
