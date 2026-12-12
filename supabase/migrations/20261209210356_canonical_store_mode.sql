BEGIN;
-- The stored sales_mode is a presentation/operational projection of the canonical
-- initial contract. It is never a substitute for verified entitlements.
CREATE FUNCTION commercial_private.project_initial_store_mode()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE expected_mode text; base_count integer;
BEGIN
 IF NEW.operation_kind<>'initial' THEN RETURN NEW;END IF;
 PERFORM personalized_private.lock_shop(NEW.store_id);
 SELECT count(*),min(d.sales_mode) INTO base_count,expected_mode
 FROM commercial_private.quotes q
 JOIN commercial_private.quote_items qi ON qi.quote_id=q.id AND qi.kind='base' AND qi.quantity=1
 JOIN commercial_private.offer_definitions d ON d.code=qi.offer_code AND d.kind='base'
 WHERE q.id=NEW.quote_id AND q.store_id=NEW.store_id AND q.actor_id=NEW.actor_id
 AND q.environment=NEW.environment AND q.account_id=NEW.account_id AND q.change_kind='initial';
 IF base_count<>1 OR expected_mode NOT IN ('catalog','storefront')
 THEN RAISE EXCEPTION 'COMMERCIAL_INITIAL_MODE_INVALID';END IF;
 UPDATE public.stores SET sales_mode=expected_mode
 WHERE id=NEW.store_id AND sales_mode IS DISTINCT FROM expected_mode;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION commercial_private.project_initial_store_mode() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER commercial_project_initial_mode
 AFTER INSERT ON commercial_private.operations FOR EACH ROW
 WHEN (NEW.operation_kind='initial')
 EXECUTE FUNCTION commercial_private.project_initial_store_mode();

-- Keep the display projection aligned when the actual right changes. For
-- historical or failed grants with no current right, leave the store untouched.
CREATE FUNCTION commercial_private.project_entitled_store_mode()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE rights jsonb; expected_mode text;
BEGIN
 PERFORM personalized_private.lock_shop(NEW.store_id);
 rights:=commercial_private.rights(NEW.store_id);
 expected_mode:=rights->>'mode';
 IF rights->>'allowed'='true' AND expected_mode IN ('catalog','storefront') THEN
  UPDATE public.stores SET sales_mode=expected_mode
  WHERE id=NEW.store_id AND sales_mode IS DISTINCT FROM expected_mode;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION commercial_private.project_entitled_store_mode() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER commercial_project_grant_mode
 AFTER INSERT OR UPDATE OF revoked_at ON commercial_private.grants FOR EACH ROW
 EXECUTE FUNCTION commercial_private.project_entitled_store_mode();
CREATE TRIGGER commercial_project_confirmed_mode
 AFTER UPDATE OF state ON commercial_private.operations FOR EACH ROW
 WHEN (NEW.state='confirmed' AND OLD.state IS DISTINCT FROM NEW.state)
 EXECUTE FUNCTION commercial_private.project_entitled_store_mode();

-- No public write authority is introduced. The existing legacy mode RPC is
-- additionally prevented from changing an active canonical plan's projection.
CREATE FUNCTION commercial_private.guard_entitled_store_mode()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE rights jsonb;
BEGIN
 IF NEW.sales_mode IS NOT DISTINCT FROM OLD.sales_mode THEN RETURN NEW;END IF;
 rights:=commercial_private.rights(OLD.id);
 IF rights->>'allowed'='true' AND rights->>'mode' IN ('catalog','storefront')
 AND NEW.sales_mode IS DISTINCT FROM rights->>'mode'
 THEN RAISE EXCEPTION 'COMMERCIAL_MODE_REQUIRES_PLAN_CHANGE' USING errcode='42501';END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION commercial_private.guard_entitled_store_mode() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER commercial_guard_entitled_mode
 BEFORE UPDATE OF sales_mode ON public.stores FOR EACH ROW
 EXECUTE FUNCTION commercial_private.guard_entitled_store_mode();

-- Repair only stores with an independently verified active canonical right.
WITH verified AS (SELECT id,commercial_private.rights(id) AS rights FROM public.stores)
UPDATE public.stores s SET sales_mode=v.rights->>'mode'
FROM verified v WHERE s.id=v.id AND v.rights->>'allowed'='true'
AND v.rights->>'mode' IN ('catalog','storefront') AND s.sales_mode IS DISTINCT FROM v.rights->>'mode';
COMMIT;
