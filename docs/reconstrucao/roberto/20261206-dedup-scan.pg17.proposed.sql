-- REVISÃO SOMENTE: NÃO EXECUTAR NA BASE OFICIAL.
-- Próxima etapa (com backup/restauração comprovados): materializar como
-- migration versionada no ledger canônico e executar após PG17 integrado.
-- Non-destructive replacement: existing jobs, amounts, approvals and secrets
-- remain unchanged. Reject divergence instead of patching blindly.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $safe$
DECLARE
  old_def text;
  source_anchor constant text := 'job_key_value:=''scan-v2:''';
  lock_and_guard constant text := $guard$
     -- Same per-payment advisory key used by billing_request_observation;
     -- serialize with polling and other scan targets for this payment/account.
     PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
       pg_catalog.jsonb_build_array(p_environment,p_account,pay)::text, 0));
     -- Never retry/duplicate an unresolved or quarantined payment through scanning.
     -- Completed payments remain eligible for a later independent observation.
     IF EXISTS (
       SELECT 1 FROM billing_private.jobs existing
        WHERE existing.environment = p_environment
          AND existing.account_id = p_account
          AND existing.kind = 'payment'
          AND existing.payment_id = pay
          AND existing.state IN ('queued','processing','quarantined')
     ) THEN CONTINUE; END IF;
  $guard$;
BEGIN
  old_def := pg_get_functiondef('public.billing_finish_scan(text,uuid,bigint,uuid,text[],integer,text)'::regprocedure);
  IF position(source_anchor IN old_def)=0
     OR position('on conflict(provider,environment,account_id,kind,job_key) do nothing' IN lower(old_def))=0
     OR position('billing_private.scan_targets' IN old_def)=0
  THEN RAISE EXCEPTION 'ROBERTO_SCAN_BASELINE_DIVERGED'; END IF;
  IF position('existing.state IN (' IN old_def)>0
  THEN RAISE EXCEPTION 'ROBERTO_SCAN_ALREADY_PATCHED'; END IF;
  EXECUTE replace(old_def, source_anchor, lock_and_guard || E'\n     ' || source_anchor);
END $safe$;
COMMIT;
