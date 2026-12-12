-- Assertions run under separate SQL roles. No real Auth token is involved.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.products WHERE id='30000000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'cross-tenant product'; END IF;
 IF EXISTS(SELECT 1 FROM public.billing_charges WHERE provider_payment_id='pay_eva_fixture') THEN RAISE EXCEPTION 'cross-tenant financial'; END IF;
 UPDATE public.products SET name='denied' WHERE id='30000000-0000-4000-8000-000000000001';
 IF FOUND THEN RAISE EXCEPTION 'cross-tenant write'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',false);
SELECT set_config('request.jwt.claim.session_id','60000000-0000-4000-8000-000000000003',false);
SELECT set_config('request.jwt.claim.aal','aal1',false);
DO $$ BEGIN IF public.is_platform_admin() THEN RAISE EXCEPTION 'AAL1 without code was authorized'; END IF; END $$;
SELECT set_config('request.jwt.claim.aal','aal2',false);
DO $$ BEGIN IF NOT public.is_platform_admin() THEN RAISE EXCEPTION 'AAL2 authorized admin denied'; END IF; END $$;
RESET ROLE;
-- Probe current behavior after external Auth deletion; gate records a failure if still authorized.
DELETE FROM auth.sessions WHERE id='60000000-0000-4000-8000-000000000003';
SET ROLE authenticated;
SELECT 'revoked_session_admin_allowed='||public.is_platform_admin()::text;
RESET ROLE;
INSERT INTO auth.sessions VALUES('60000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000003');
