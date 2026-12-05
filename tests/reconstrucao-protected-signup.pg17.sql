-- Disposable PG17 only; prove signup succeeds without free-credit grant.
BEGIN;
DO $test$
DECLARE actor uuid:='e0000000-0000-4000-8000-000000000901';
BEGIN
 IF NOT EXISTS(SELECT 1 FROM eva_isolated.marker WHERE id='synthetic-only') THEN RAISE EXCEPTION 'NOT_DISPOSABLE'; END IF;
 IF EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='auth.users'::regclass AND tgname='ai_trial_on_signup') THEN RAISE EXCEPTION 'FREE_AI_TRIGGER_REMAINS';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='auth.users'::regclass AND tgname='record_signup_terms_receipt' AND tgenabled IN ('O','A')) THEN RAISE EXCEPTION 'SIGNUP_TERMS_TRIGGER_LOST';END IF;
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(actor,'protected-signup@example.invalid',NULL);
 BEGIN
  PERFORM public.commercial_ensure_minimal_store(actor,NULL);
  RAISE EXCEPTION 'UNCONFIRMED_EMAIL_ALLOWED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 UPDATE auth.users SET email_confirmed_at=now() WHERE id=actor;
 IF public.commercial_ensure_minimal_store(actor,NULL) IS NULL THEN RAISE EXCEPTION 'CONFIRMED_EMAIL_DENIED';END IF;
 RAISE NOTICE 'PASS unconfirmed email denied, confirmed minimal store admitted';
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=actor) OR EXISTS(SELECT 1 FROM public.ai_trial_grants WHERE owner_id=actor) THEN RAISE EXCEPTION 'SIGNUP_OR_FREE_CREDIT_REGRESSION';END IF;
 IF public.ai_trial_remaining(NULL::uuid)<>0 THEN RAISE EXCEPTION 'FREE_CREDITS_AVAILABLE';END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='ai_private' AND p.proname='grant_trial_on_signup' AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE') OR has_function_privilege('service_role',p.oid,'EXECUTE'))) THEN RAISE EXCEPTION 'RETIRED_GRANT_CALLABLE';END IF;
END $test$;
ROLLBACK;
