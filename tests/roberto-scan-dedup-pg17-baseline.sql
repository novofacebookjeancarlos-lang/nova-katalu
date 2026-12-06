-- RED: baseline function permits an orphaned quarantine to be re-enqueued by a scan.
SELECT public.billing_finish_scan(
 'production','00000000-0000-0000-0000-000000000011',10,
 '00000000-0000-0000-0000-000000000022',
 ARRAY['pay_quarantine'],0,NULL);
DO $t$
BEGIN
 IF (SELECT count(*) FROM billing_private.jobs WHERE payment_id='pay_quarantine') IS DISTINCT FROM 2
 THEN RAISE EXCEPTION 'BASELINE_NO_REPRODUCTION'; END IF;
 RAISE NOTICE 'RED confirmed: original scan enqueued second job for quarantined payment';
END $t$;
