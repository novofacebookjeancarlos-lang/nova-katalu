-- Synthetic only. Baseline behavior already probed; run after proposal in disposable DB.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',false);
SELECT set_config('request.jwt.claim.session_id','60000000-0000-4000-8000-000000000003',false);
SELECT set_config('request.jwt.claim.aal','aal2',false);
DO $$ BEGIN IF NOT public.is_platform_admin() THEN RAISE EXCEPTION 'valid admin denied'; END IF; END $$;
RESET ROLE;
DELETE FROM auth.sessions WHERE id='60000000-0000-4000-8000-000000000003';
SET ROLE authenticated;
DO $$ BEGIN
 IF public.is_platform_admin() THEN RAISE EXCEPTION 'revoked admin allowed'; END IF;
 BEGIN
   PERFORM public.control_metrics();
   RAISE EXCEPTION 'revoked admin reached Control';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
SELECT set_config('request.jwt.claim.session_id','',false);
DO $$ BEGIN
 IF NOT public.owns_media_path('20000000-0000-4000-8000-000000000001/product/fixture.webp') THEN RAISE EXCEPTION 'owner denied'; END IF;
 IF public.owns_media_path('20000000-0000-4000-8000-000000000002/product/fixture.webp') THEN RAISE EXCEPTION 'cross-tenant media allowed'; END IF;
END $$;
RESET ROLE;
INSERT INTO control_private.account_blocks(user_id,actor_id,reason) VALUES
 ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003','fixture suspended');
SET ROLE authenticated;
DO $$ BEGIN
 IF public.owns_media_path('20000000-0000-4000-8000-000000000001/product/fixture.webp') THEN RAISE EXCEPTION 'blocked account retained Storage permissions'; END IF;
END $$;
RESET ROLE;
