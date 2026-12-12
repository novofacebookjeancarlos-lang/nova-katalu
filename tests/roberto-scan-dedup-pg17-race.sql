DO $t$
BEGIN
 IF (SELECT count(*) FROM billing_private.jobs WHERE payment_id='pay_parallel')<>1
 THEN RAISE EXCEPTION 'E3_RACE_DUPLICATED'; END IF;
 IF (SELECT count(*) FROM billing_private.scan_targets WHERE id IN (12,13) AND lease_id IS NULL)<>2
 THEN RAISE EXCEPTION 'E3_RACE_SCAN_NOT_COMPLETED'; END IF;
 RAISE NOTICE 'GREEN parallel PG17: one pending payment from two independent concurrent scan leases';
END $t$;
