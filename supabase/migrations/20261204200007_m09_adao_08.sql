-- CANDIDATE ADÃO M04. Executar SOMENTE em PostgreSQL 17 descartável.
-- A remoção real requer aprovação e code review de Roberto + Eva + coordenador.
-- NÃO substitui comprovação de titularidade financeira por contrato.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$
DECLARE legacy record; plan record; upgrade record; store_col smallint;
 kind_col smallint; status_col smallint;
BEGIN
 SELECT attnum INTO store_col FROM pg_attribute WHERE attrelid='public.subscriptions'::regclass
  AND attname='store_id' AND NOT attisdropped;
 SELECT attnum INTO kind_col FROM pg_attribute WHERE attrelid='public.subscriptions'::regclass
  AND attname='kind' AND NOT attisdropped;
 SELECT attnum INTO status_col FROM pg_attribute WHERE attrelid='public.subscriptions'::regclass
  AND attname='status' AND NOT attisdropped;
 SELECT i.indexrelid,i.indisunique,i.indisvalid,i.indisready,i.indislive,i.indnkeyatts,i.indnatts,
  i.indkey::text AS keys,i.indpred,i.indexprs,am.amname AS method,i.indisprimary,i.indimmediate,
  (SELECT count(*) FROM pg_constraint c WHERE c.conindid=i.indexrelid) AS owning_constraints,
  pg_get_expr(i.indpred,i.indrelid) AS predicate
 INTO legacy FROM pg_index i JOIN pg_class ix ON ix.oid=i.indexrelid JOIN pg_am am ON am.oid=ix.relam WHERE i.indexrelid='public.subscriptions_legacy_store_unique'::regclass;
 IF NOT FOUND OR legacy.indisunique IS DISTINCT FROM true OR
  legacy.indisvalid IS DISTINCT FROM true OR legacy.indisready IS DISTINCT FROM true OR
  legacy.indislive IS DISTINCT FROM true OR legacy.indnkeyatts<>1 OR legacy.indnatts<>1 OR
  legacy.keys<>store_col::text OR legacy.indpred IS NOT NULL OR legacy.indexprs IS NOT NULL OR
  legacy.owning_constraints<>0 OR legacy.method<>'btree' OR legacy.indisprimary OR NOT legacy.indimmediate THEN RAISE EXCEPTION 'LEGACY_UNIQUE_STRUCTURAL_MISMATCH'; END IF;
 SELECT i.indisunique,i.indisvalid,i.indisready,i.indislive,i.indnkeyatts,i.indnatts,
  i.indkey::text AS keys,i.indexprs,am.amname AS method,i.indisprimary,i.indimmediate,pg_get_expr(i.indpred,i.indrelid) predicate
 INTO plan FROM pg_index i JOIN pg_class ix ON ix.oid=i.indexrelid JOIN pg_am am ON am.oid=ix.relam WHERE i.indexrelid='public.subscriptions_one_base_plan'::regclass;
 IF NOT FOUND OR plan.indisunique IS DISTINCT FROM true OR plan.indisvalid IS DISTINCT FROM true OR
  plan.indisready IS DISTINCT FROM true OR plan.indislive IS DISTINCT FROM true OR
  plan.indnkeyatts<>1 OR plan.indnatts<>1 OR plan.keys<>store_col::text OR plan.indexprs IS NOT NULL OR
  plan.method<>'btree' OR plan.indisprimary OR NOT plan.indimmediate OR
  plan.predicate IS DISTINCT FROM '(kind = ''plan''::text)'
 THEN RAISE EXCEPTION 'BASE_PLAN_INDEX_STRUCTURAL_MISMATCH';END IF;
 SELECT i.indisunique,i.indisvalid,i.indisready,i.indislive,i.indnkeyatts,i.indnatts,
  i.indkey::text AS keys,i.indexprs,am.amname AS method,i.indisprimary,i.indimmediate,pg_get_expr(i.indpred,i.indrelid) predicate
 INTO upgrade FROM pg_index i JOIN pg_class ix ON ix.oid=i.indexrelid JOIN pg_am am ON am.oid=ix.relam WHERE i.indexrelid='public.subscriptions_one_open_upgrade'::regclass;
 IF NOT FOUND OR upgrade.indisunique IS DISTINCT FROM true OR upgrade.indisvalid IS DISTINCT FROM true OR
  upgrade.indisready IS DISTINCT FROM true OR upgrade.indislive IS DISTINCT FROM true OR
  upgrade.indnkeyatts<>2 OR upgrade.indnatts<>2 OR upgrade.keys<>store_col::text||' '||kind_col::text OR
  upgrade.indexprs IS NOT NULL OR upgrade.method<>'btree' OR upgrade.indisprimary OR NOT upgrade.indimmediate OR
  upgrade.predicate IS DISTINCT FROM
    '((kind <> ''plan''::text) AND (status <> ''canceled''::text))'
 THEN RAISE EXCEPTION 'ADDON_INDEX_STRUCTURAL_MISMATCH';END IF;
 IF EXISTS(SELECT 1 FROM pg_depend d WHERE d.refobjid=legacy.indexrelid AND d.deptype IN ('n','a','i'))
 THEN RAISE EXCEPTION 'LEGACY_INDEX_HAS_DEPENDENCIES';END IF;
 -- The index only protects store-wide uniqueness. Existing separate indexes must
 -- enforce one base plan and one open addon, while multiple closed rows remain valid.
END $$;
-- Enable only after the repository-wide query audit in doc 12 passes in CI.
DROP INDEX public.subscriptions_legacy_store_unique;
COMMIT;
