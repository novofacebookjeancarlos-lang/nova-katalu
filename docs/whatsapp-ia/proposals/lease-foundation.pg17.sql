-- E1 isolated candidate. NOT a deployed migration. No client provisioning or sale.
BEGIN;
CREATE ROLE wa_agent_group NOLOGIN;
CREATE SCHEMA wa_private;
CREATE SCHEMA wa_agent;
REVOKE ALL ON SCHEMA wa_private, wa_agent FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA wa_agent TO wa_agent_group;

CREATE TABLE wa_private.servers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login_role name NOT NULL UNIQUE,
  enabled boolean NOT NULL DEFAULT false,
  draining boolean NOT NULL DEFAULT false
);
CREATE TABLE wa_private.instances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id),
  assigned_server_id uuid REFERENCES wa_private.servers(id),
  owner_server_id uuid REFERENCES wa_private.servers(id),
  desired_state text NOT NULL DEFAULT 'stopped' CHECK (desired_state IN ('stopped','connected','deleted')),
  lease_until timestamptz,
  fencing_epoch bigint NOT NULL DEFAULT 0 CHECK (fencing_epoch >= 0),
  UNIQUE (store_id,id),
  CHECK ((owner_server_id IS NULL) = (lease_until IS NULL))
);
CREATE INDEX wa_instances_store_idx ON wa_private.instances(store_id);
CREATE INDEX wa_instances_assignment_idx ON wa_private.instances(assigned_server_id,lease_until);
ALTER TABLE wa_private.servers ENABLE ROW LEVEL SECURITY;
ALTER TABLE wa_private.instances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA wa_private FROM PUBLIC, anon, authenticated, service_role, wa_agent_group;

-- The authenticated database login determines identity, not request parameters.
CREATE FUNCTION wa_agent.claim_instance(p_instance uuid) RETURNS TABLE(epoch text, valid_for_ms integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s uuid; t timestamptz;
BEGIN
 SELECT id INTO s FROM wa_private.servers
 WHERE login_role=session_user AND enabled AND NOT draining FOR SHARE;
 IF s IS NULL THEN RAISE EXCEPTION 'WA_SERVER_DENIED' USING ERRCODE='42501'; END IF;
 -- Acquire the row lock before taking the time used for expiration.
 PERFORM 1 FROM wa_private.instances i WHERE i.id=p_instance AND i.assigned_server_id=s FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 t:=clock_timestamp();
 RETURN QUERY UPDATE wa_private.instances i
 SET owner_server_id=s, lease_until=t+interval '45 seconds', fencing_epoch=i.fencing_epoch+1
 WHERE i.id=p_instance AND i.assigned_server_id=s AND i.desired_state='connected'
 AND (i.lease_until IS NULL OR i.lease_until<=t)
 RETURNING i.fencing_epoch::text, 45000;
END $$;

CREATE FUNCTION wa_agent.renew_instance(p_instance uuid,p_epoch bigint) RETURNS TABLE(epoch text, valid_for_ms integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s uuid; t timestamptz;
BEGIN
 SELECT id INTO s FROM wa_private.servers
 WHERE login_role=session_user AND enabled AND NOT draining FOR SHARE;
 IF s IS NULL THEN RAISE EXCEPTION 'WA_SERVER_DENIED' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM wa_private.instances i WHERE i.id=p_instance AND i.assigned_server_id=s AND i.owner_server_id=s FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 t:=clock_timestamp();
 RETURN QUERY UPDATE wa_private.instances i SET lease_until=t+interval '45 seconds'
 WHERE i.id=p_instance AND i.owner_server_id=s AND i.assigned_server_id=s
 AND i.desired_state='connected' AND i.fencing_epoch=p_epoch AND i.lease_until>t
 RETURNING i.fencing_epoch::text, 45000;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA wa_agent FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION wa_agent.claim_instance(uuid), wa_agent.renew_instance(uuid,bigint) TO wa_agent_group;
COMMIT;
