-- Check SQLSTATE and economic invariance, not translated exception text.
SET ROLE authenticated;
DO $$ BEGIN
 BEGIN
   PERFORM public.billing_queue_health();
   RAISE EXCEPTION 'unauthorized billing queue access';
 EXCEPTION WHEN insufficient_privilege THEN
   RAISE NOTICE 'billing_queue_health denied SQLSTATE=%',SQLSTATE;
 END;
 BEGIN
   PERFORM public.billing_request_replay(1,'91000000-0000-4000-8000-000000000006','INCIDENT_RECOVERY');
   RAISE EXCEPTION 'unauthorized replay';
 EXCEPTION WHEN insufficient_privilege THEN
   RAISE NOTICE 'billing_request_replay denied SQLSTATE=%',SQLSTATE;
 END;
END $$;
RESET ROLE;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM billing_private.replay_audit WHERE operation_id='91000000-0000-4000-8000-000000000006') THEN RAISE EXCEPTION 'unauthorized replay mutation'; END IF; END $$;
