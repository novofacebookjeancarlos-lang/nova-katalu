-- Recurrence is a provider command, not a receipt acknowledgement.
-- Initial/renewal charges already use their verified recurring amount.
-- Only a final proportional financial change needs a new provider amount.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION billing_private.request_recurrence_from_evidence() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b commercial_private.operation_payment_bindings%ROWTYPE; s public.subscriptions%ROWTYPE;
BEGIN
 IF NEW.contract_id IS NULL OR NEW.result<>'applied'
 OR NEW.provider_status NOT IN ('CONFIRMED','RECEIVED','REFUNDED') THEN RETURN NEW;END IF;
 SELECT * INTO b FROM commercial_private.operation_payment_bindings
 WHERE provider_payment_id=NEW.payment_id AND subscription_id=NEW.contract_id;
 IF NOT FOUND OR b.kind<>'proportional' OR b.non_entitling THEN RETURN NEW;END IF;
 SELECT * INTO s FROM public.subscriptions WHERE id=b.subscription_id AND store_id=b.store_id
 AND kind='plan' AND provider_environment=b.environment;
 IF NOT FOUND OR s.cancel_at_period_end OR s.canceled_at IS NOT NULL
 OR s.renewal_due_on IS NULL OR s.renewal_due_on<=(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date
 OR commercial_private.rights(s.store_id)->>'source' IS DISTINCT FROM 'paid' THEN RETURN NEW;END IF;
 PERFORM billing_private.enqueue_recurrence(b.environment,b.account_id::uuid,b.store_id,'evidence:'||NEW.job_id::text);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION billing_private.request_recurrence_from_evidence() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
