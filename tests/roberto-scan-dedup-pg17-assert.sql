-- GREEN: new scan respects quarantine, queued, processing, and account scope.
DO $t$
DECLARE ok boolean;
BEGIN
 ok:=public.billing_finish_scan('production','00000000-0000-0000-0000-000000000011',10,
 '00000000-0000-0000-0000-000000000022',
 ARRAY['pay_quarantine','pay_queued','pay_processing','pay_done','pay_new'],0,NULL);
 IF NOT ok THEN RAISE EXCEPTION 'E3_FIRST_SCAN_FALSE'; END IF;
 ok:=public.billing_finish_scan('production','00000000-0000-0000-0000-000000000011',11,
 '00000000-0000-0000-0000-000000000022',
 ARRAY['pay_quarantine','pay_queued','pay_processing','pay_done','pay_new'],0,NULL);
 IF NOT ok THEN RAISE EXCEPTION 'E3_SECOND_SCAN_FALSE'; END IF;
 IF EXISTS (SELECT * FROM fixture_quarantine_snapshot EXCEPT SELECT * FROM billing_private.jobs)
 OR EXISTS (SELECT * FROM billing_private.jobs WHERE state='quarantined' EXCEPT SELECT * FROM fixture_quarantine_snapshot)
 THEN RAISE EXCEPTION 'E3_QUARANTINE_MODIFIED'; END IF;
 IF (SELECT count(*) FROM billing_private.jobs WHERE payment_id='pay_quarantine')<>1
 OR (SELECT count(*) FROM billing_private.jobs WHERE payment_id='pay_queued')<>1
 OR (SELECT count(*) FROM billing_private.jobs WHERE payment_id='pay_processing')<>1
 OR (SELECT count(*) FROM billing_private.jobs WHERE payment_id='pay_done')<>2
 OR (SELECT count(*) FROM billing_private.jobs WHERE payment_id='pay_new')<>1
 THEN RAISE EXCEPTION 'E3_DUPLICATE_OR_MISSING_PAYMENT'; END IF;
 RAISE NOTICE 'GREEN sequential: quarantine untouched, unresolved payment deduplicated, done rescan allowed';
END $t$;
