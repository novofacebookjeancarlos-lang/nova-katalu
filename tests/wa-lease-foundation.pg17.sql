-- Disposable fixture: no production store, role, password or data.
\set ON_ERROR_STOP on
CREATE ROLE wa_test_a LOGIN IN ROLE wa_agent_group;
CREATE ROLE wa_test_b LOGIN IN ROLE wa_agent_group;
INSERT INTO public.stores(id) VALUES ('00000000-0000-4000-8000-000000000011'),('00000000-0000-4000-8000-000000000012');
INSERT INTO wa_private.servers(id,login_role,enabled) VALUES
 ('00000000-0000-4000-8000-000000000021','wa_test_a',true),
 ('00000000-0000-4000-8000-000000000022','wa_test_b',true);
INSERT INTO wa_private.instances(id,store_id,assigned_server_id,desired_state) VALUES
 ('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000021','connected'),
 ('00000000-0000-4000-8000-000000000032','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000022','connected');
SET SESSION AUTHORIZATION wa_test_a;
DO $$ BEGIN
 IF (SELECT epoch FROM wa_agent.claim_instance('00000000-0000-4000-8000-000000000031')) IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'claim'; END IF;
 IF EXISTS(SELECT FROM wa_agent.claim_instance('00000000-0000-4000-8000-000000000031')) THEN RAISE EXCEPTION 'double claim'; END IF;
 IF EXISTS(SELECT FROM wa_agent.claim_instance('00000000-0000-4000-8000-000000000032')) THEN RAISE EXCEPTION 'cross-server claim'; END IF;
 IF EXISTS(SELECT FROM wa_agent.renew_instance('00000000-0000-4000-8000-000000000031',0)) THEN RAISE EXCEPTION 'old epoch'; END IF;
 IF (SELECT epoch FROM wa_agent.renew_instance('00000000-0000-4000-8000-000000000031',1)) IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'renewal'; END IF;
 BEGIN PERFORM 1 FROM wa_private.instances; RAISE EXCEPTION 'direct read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET SESSION AUTHORIZATION;
UPDATE wa_private.instances SET assigned_server_id='00000000-0000-4000-8000-000000000022',lease_until=clock_timestamp()-interval '1 second' WHERE id='00000000-0000-4000-8000-000000000031';
SET SESSION AUTHORIZATION wa_test_b;
DO $$ BEGIN
 IF (SELECT epoch FROM wa_agent.claim_instance('00000000-0000-4000-8000-000000000031')) IS DISTINCT FROM '2' THEN RAISE EXCEPTION 'failover'; END IF;
 IF EXISTS(SELECT FROM wa_agent.renew_instance('00000000-0000-4000-8000-000000000031',1)) THEN RAISE EXCEPTION 'fence'; END IF;
END $$;
RESET SESSION AUTHORIZATION;
SET SESSION AUTHORIZATION wa_test_a;
DO $$ BEGIN
 IF EXISTS(SELECT FROM wa_agent.renew_instance('00000000-0000-4000-8000-000000000031',2)) THEN RAISE EXCEPTION 'wrong owner'; END IF;
END $$;
RESET SESSION AUTHORIZATION;
UPDATE wa_private.servers SET enabled=false WHERE login_role='wa_test_b';
SET SESSION AUTHORIZATION wa_test_b;
DO $$ BEGIN
 BEGIN PERFORM wa_agent.renew_instance('00000000-0000-4000-8000-000000000031',2); RAISE EXCEPTION 'revocation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET SESSION AUTHORIZATION;
DO $$ BEGIN
 IF has_schema_privilege('anon','wa_agent','USAGE') OR has_schema_privilege('authenticated','wa_agent','USAGE') OR has_schema_privilege('service_role','wa_agent','USAGE') THEN RAISE EXCEPTION 'public schema privilege'; END IF;
 IF has_function_privilege('authenticated','wa_agent.claim_instance(uuid)','EXECUTE') OR has_function_privilege('anon','wa_agent.renew_instance(uuid,bigint)','EXECUTE') THEN RAISE EXCEPTION 'public execute'; END IF;
END $$;
SELECT 'wa lease synthetic invariants passed' AS result;
