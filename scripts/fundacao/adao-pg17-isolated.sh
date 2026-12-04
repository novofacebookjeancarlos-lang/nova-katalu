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
# SQLSTATE 428C9 regression: source_job_id is explicit, mandatory FK, never GENERATED.
db -At -c "SELECT attnotnull AND attgenerated='' FROM pg_attribute WHERE attrelid='commercial_private.financial_observations'::regclass AND attname='source_job_id'" | grep -qx t
db -At -c "SELECT count(*) FROM pg_constraint WHERE conrelid='commercial_private.financial_observations'::regclass AND conname IN ('commercial_projection_source_job_fk','commercial_projection_source_job_unique')" | grep -qx 2
db -At -c "SELECT public.billing_commercial_release_marker()" | grep -qx 'roberto-adao-atomic-v3'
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
echo 'PG17 product creation without financial right fails closed: PASS'
