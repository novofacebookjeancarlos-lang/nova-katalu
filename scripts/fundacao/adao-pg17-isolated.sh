#!/usr/bin/env bash
# Only GitHub's ephemeral, networkless PostgreSQL 17, never a project database.
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = true ] || { echo 'GH_RUNNER_REQUIRED'; exit 2; }
[ -z "${DATABASE_URL:-}${PGHOST:-}${PGSERVICE:-}${SUPABASE_DB_URL:-}" ] || { echo 'EXTERNAL_DB_FORBIDDEN'; exit 2; }
controller="$(realpath "$1")"; roberto="$(realpath "$2")"; target="$(realpath "$3")"
tmp="$(mktemp -d)"; chmod 700 "$tmp"
container="adao-pg17-${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}"
cleanup(){ docker rm -f "$container" >/dev/null 2>&1 || true; rm -rf "$tmp"; }
trap cleanup EXIT
# Fake and isolated credentials are discarded with the container.
docker run -d --rm --network none --name "$container" -e POSTGRES_PASSWORD=synthetic-only -e POSTGRES_DB=adao_fixture postgres:17-bookworm >/dev/null
for i in $(seq 1 60); do docker exec "$container" pg_isready -U postgres -d adao_fixture >/dev/null 2>&1 && break; sleep 1; done
db(){ docker exec -i "$container" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d adao_fixture "$@"; }
db -At -c "SELECT current_setting('server_version_num')::int BETWEEN 170000 AND 179999" | grep -qx t
db < "$controller/scripts/fundacao/pg-bootstrap.sql"
db -c 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLES TO anon,authenticated,service_role'
node "$controller/scripts/fundacao/ledger.mjs" "$target" "$controller/docs/fundacao/eva/canonical-ledger.json" order > "$tmp/order"
while IFS= read -r migration; do
 db --single-transaction --file=- < "$target/supabase/migrations/$migration" >/dev/null
done < "$tmp/order"
echo 'PG17 canonical migration reconstruction: PASS'
# Real economic authority is Roberto's candidate; no developer creates fake paid rights.
for file in billing-durable.proposed.sql billing-reconciliation.proposed.sql \
 billing-ai-adjustments.proposed.sql billing-cancellation.proposed.sql billing-control.proposed.sql; do
 db --single-transaction --file=- < "$roberto/docs/fundacao/roberto/$file" >/dev/null
 echo "Roberto candidate installed: $file"
done
# Rebuild Adão source-linked schema first, then Roberto's ONLY finance writer and gateway.
db --single-transaction --file=- < "$target/docs/fundacao/adao/07-commercial-core.pg17.candidate.sql" >/dev/null
db --single-transaction --file=- < "$target/docs/fundacao/adao/11-commercial-finalization.candidate.sql" >/dev/null
db --single-transaction --file=- < "$roberto/docs/fundacao/roberto/billing-commercial-integration.proposed.sql" >/dev/null
db --single-transaction --file=- < "$roberto/docs/fundacao/roberto/billing-quote-gateway.proposed.sql" >/dev/null
# The historical first-cycle bug is corrected ONLY by a new review-only candidate.
db --single-transaction --file=- < "$target/docs/fundacao/adao/15-commercial-paid-access-first-cycle.candidate.sql" >/dev/null
echo 'Adão first-payment authorization patch compiled on PG17: PASS'
# SQLSTATE 428C9 regression: source_job_id is explicit, mandatory FK, never GENERATED.
db -At -c "SELECT attnotnull AND attgenerated='' FROM pg_attribute WHERE attrelid='commercial_private.financial_observations'::regclass AND attname='source_job_id'" | grep -qx t
db -At -c "SELECT count(*) FROM pg_constraint WHERE conrelid='commercial_private.financial_observations'::regclass AND conname IN ('commercial_projection_source_job_fk','commercial_projection_source_job_unique')" | grep -qx 2
db -At -c "SELECT public.billing_commercial_release_marker()" | grep -qx 'roberto-adao-atomic-v3'
# PostgreSQL 17 catalog checks: column type, nullability, valid constraints, source
# guard, sole writer, financial identity, and eight-argument transition contract.
db <<'SQL'
DO $verify$
DECLARE source_att smallint; referenced_att smallint; source_type oid;
 source_notnull boolean; source_generated text; source_identity text; source_default boolean;
 guard_body text;
BEGIN
 SELECT attnum,atttypid,attnotnull,attgenerated,attidentity,atthasdef
 INTO source_att,source_type,source_notnull,source_generated,source_identity,source_default
 FROM pg_attribute WHERE attrelid='commercial_private.financial_observations'::regclass
   AND attname='source_job_id' AND NOT attisdropped;
 IF source_att IS NULL OR source_type<>'pg_catalog.int8'::regtype OR NOT source_notnull
    OR source_generated<>'' OR source_identity<>'' OR source_default
 THEN RAISE EXCEPTION 'SOURCE_JOB_COLUMN_INVALID';END IF;
 SELECT attnum INTO referenced_att FROM pg_attribute
 WHERE attrelid='billing_private.observations'::regclass AND attname='job_id' AND NOT attisdropped;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint c
   WHERE c.conrelid='commercial_private.financial_observations'::regclass
    AND c.conname='commercial_projection_source_job_fk' AND c.contype='f' AND c.convalidated
    AND c.confrelid='billing_private.observations'::regclass
    AND c.conkey=ARRAY[source_att]::smallint[] AND c.confkey=ARRAY[referenced_att]::smallint[])
 THEN RAISE EXCEPTION 'SOURCE_JOB_FK_INVALID';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint c JOIN pg_index i ON i.indexrelid=c.conindid
   WHERE c.conrelid='commercial_private.financial_observations'::regclass
    AND c.conname='commercial_projection_source_job_unique' AND c.contype='u' AND c.convalidated
    AND c.conkey=ARRAY[source_att]::smallint[] AND i.indisunique AND i.indisvalid AND i.indisready)
 THEN RAISE EXCEPTION 'SOURCE_JOB_UNIQUENESS_INVALID';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger t
   WHERE t.tgrelid='commercial_private.financial_observations'::regclass
    AND t.tgname='commercial_projection_source_guard' AND t.tgenabled IN ('O','A')
    AND t.tgfoid='commercial_private.check_projection_source()'::regprocedure)
 THEN RAISE EXCEPTION 'SOURCE_PROVENANCE_GUARD_MISSING';END IF;
 guard_body:=pg_get_functiondef('commercial_private.check_projection_source()'::regprocedure);
 IF position('f.job_id=NEW.source_job_id' IN guard_body)=0
    OR position('f.observation_sequence=NEW.provider_revision' IN guard_body)=0
    OR position('j.account_id::text=c.account_id' IN guard_body)=0
    OR position('f.payment_id=c.charge_id' IN guard_body)=0
    OR position('ch.entitlement_id=s.id' IN guard_body)=0
    OR position('COMMERCIAL_PROJECTION_SOURCE_INVALID' IN guard_body)=0
 THEN RAISE EXCEPTION 'SOURCE_FINANCIAL_IDENTITY_GUARD_INVALID';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger t
   WHERE t.tgrelid='billing_private.observations'::regclass
    AND t.tgname='roberto_project_commercial_observation' AND t.tgenabled IN ('O','A')
    AND t.tgfoid='billing_private.project_commercial_observation()'::regprocedure)
 THEN RAISE EXCEPTION 'ROBERTO_SOURCE_TRIGGER_MISSING';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='billing_private' AND p.proname='project_commercial_observation'
    AND pg_get_functiondef(p.oid) ~* 'INSERT[[:space:]]+INTO[[:space:]]+commercial_private[.]financial_observations')
 OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE p.prokind='f'
    AND pg_get_functiondef(p.oid) ~* 'INSERT[[:space:]]+INTO[[:space:]]+commercial_private[.]financial_observations'
    AND NOT (n.nspname='billing_private' AND p.proname='project_commercial_observation'))
 THEN RAISE EXCEPTION 'COMPETING_FINANCIAL_PROJECTION_WRITER';END IF;
 IF has_table_privilege('service_role','commercial_private.financial_observations','INSERT')
    OR has_table_privilege('service_role','commercial_private.financial_observations','UPDATE')
    OR has_table_privilege('service_role','commercial_private.financial_observations','DELETE')
    OR has_table_privilege('authenticated','commercial_private.financial_observations','INSERT')
    OR has_table_privilege('anon','commercial_private.financial_observations','INSERT')
 THEN RAISE EXCEPTION 'UNAUTHORIZED_FINANCIAL_WRITER';END IF;
 IF to_regprocedure('public.commercial_transition_operation(uuid,uuid,text,text,uuid,text,text,text)') IS NULL
    OR has_function_privilege('service_role',
      'public.commercial_transition_operation(uuid,uuid,text,text,uuid,text,text,text)','EXECUTE')
 THEN RAISE EXCEPTION 'COMMERCIAL_TRANSITION_AUTHORITY_INVALID';END IF;
 IF to_regprocedure('public.commercial_save_catalog_product_atomic(uuid,uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,uuid,boolean)') IS NOT NULL
 THEN RAISE EXCEPTION 'DUPLICATE_PRODUCT_ORCHESTRATOR';END IF;
END $verify$;
SQL
echo 'PostgreSQL 17 catalog provenance, single finance writer and sole product ingress: PASS'
echo 'Adão and latest Roberto SQL source provenance compilation: PASS'
# Create synthetic owned stores and owner; invoices remain unpaid by design.
db < "$controller/scripts/fundacao/pg-fixture.sql"
db < "$target/tests/commercial-pg17-fixture.sql"
# PostgreSQL independent sessions, same quote, different operation IDs; one accepted row.
q="$(db -At -c "SELECT public.commercial_create_quote('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',environment,'90000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001',1,((clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date+1))->>'quoteId' FROM public.platform_billing_environment WHERE singleton" | tail -1)"
[[ "$q" =~ ^[0-9a-f-]{36}$ ]] || { echo 'QUOTE_ISSUANCE_FAILED'; exit 1; }
accept(){ db -At -c "SELECT public.commercial_accept_quote('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',environment,'90000000-0000-4000-8000-000000000001','$q','$1','synthetic-v1',499,clock_timestamp()) FROM public.platform_billing_environment WHERE singleton"; }
accept 'b0000000-0000-4000-8000-000000000001' > "$tmp/first" & first=$!
accept 'b0000000-0000-4000-8000-000000000002' > "$tmp/second" & second=$!
wait "$first"; wait "$second"
db -At -c "SELECT COUNT(*) FROM commercial_private.operations WHERE quote_id='$q'" | grep -qx 1
if [ "$(grep -oh 'b0000000-0000-4000-8000-00000000000[12]' "$tmp/first" "$tmp/second" | sort -u | wc -l)" -ne 1 ]; then
 echo 'QUOTE_CONCURRENT_DEDUPE_FAILED'; exit 1; fi
echo 'Concurrent accept with independent PG17 sessions: PASS'
# Existing legacy index can be dropped only AFTER structural checks, on this synthetic clone.
db --single-transaction --file=- < "$target/docs/fundacao/adao/09-subscriptions-index-replacement.candidate.sql" >/dev/null
# Tenant may now have plan + independent addons, still only one open per service.
db < "$target/tests/commercial-pg17-index-fixture.sql"
echo 'Structural index replacement and synthetic multi-subscriptions: PASS'

# Never fabricate paid coverage; a product creation must fail with unpaid synthetic contract.
db -At -c "SELECT count(*) FROM commercial_private.financial_observations" | grep -qx 0
db < "$target/tests/commercial-pg17-product-negative.sql"
echo 'PG17 product quota reservation without financial right fails closed: PASS'
db < "$target/tests/commercial-pg17-first-payment-rights.sql"
echo 'PG17 unpaid plan, trial, courtesy, lifetime, refund and tenant scope: PASS'
