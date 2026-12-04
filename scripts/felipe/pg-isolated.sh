#!/usr/bin/env bash
# Felipe-only executable PG17 validation. Never contacts the official database.
set -euo pipefail
target="$(realpath "${1:?target required}")"
controller="$(realpath "${2:?Eva controller required}")"
[ "${GITHUB_ACTIONS:-}" = "true" ] || { echo "Require ephemeral GitHub runner"; exit 2; }
[ -z "${DATABASE_URL:-}${PGHOST:-}${PGSERVICE:-}${SUPABASE_DB_URL:-}" ] || { echo "External DB settings forbidden"; exit 2; }
work="$(mktemp -d)"; chmod 700 "$work"
container="felipe-pg-${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}"
cleanup(){ docker rm -f "$container" >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT
docker run -d --network none --name "$container" -e POSTGRES_PASSWORD=felipe-synthetic-only -e POSTGRES_DB=felipe_fixture postgres:17-bookworm >/dev/null
for i in $(seq 1 75); do docker exec "$container" pg_isready -U postgres -d felipe_fixture >/dev/null 2>&1 && break; sleep 1; done
db(){ docker exec -i "$container" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d felipe_fixture "$@"; }
test "$(db -At -c "show server_version_num")" -ge 170000
db < "$controller/scripts/fundacao/pg-bootstrap.sql"
# Eva's pinned synthetic Auth definition predates these hosted Supabase Auth
# columns. Extend ONLY the disposable fixture to match read-only official schema.
db -c "ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS deleted_at timestamptz"
db -c "ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS is_anonymous boolean NOT NULL DEFAULT false"
db -c "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLES TO anon,authenticated,service_role"
db -At -c "SELECT id FROM eva_isolated.marker" | grep -qx synthetic-only
node "$controller/scripts/fundacao/ledger.mjs" "$target" "$controller/docs/fundacao/eva/canonical-ledger.json" order > "$work/migrations"
count=0
while IFS= read -r migration; do
  [ -n "$migration" ] || continue
  if ! db --single-transaction --file=- < "$target/supabase/migrations/$migration" > "$work/ddl.log" 2>&1; then
    echo "HISTORICAL_MIGRATION_FAILED: $migration"
    sed -n '/^ERROR:/p' "$work/ddl.log" | cut -c1-300
    exit 1
  fi
  count=$((count+1))
done < "$work/migrations"
echo "Historical SQL reconstructed: $count migrations"
test "$count" -ge 104
db < "$controller/scripts/fundacao/pg-fixture.sql"
proposals=(
 "2026-12-04_orders_returns_channels.proposed.sql"
 "2026-12-04_stock_authority.proposed.sql"
 "2026-12-04_payment_webhook_closed_checkout.proposed.sql"
 "2026-12-04_atomic_shipping_settings.proposed.sql"
 "2026-12-04_mp_inbox_and_binding.proposed.sql"
 "2026-12-04_stock-writers.proposed.sql"
)
for file in "${proposals[@]}"; do
  echo "Felipe PG17 proposal: $file"
  if db --single-transaction --file=- < "$target/docs/fundacao/felipe/$file" > "$work/proposal.log" 2>&1; then
    echo "PROPOSAL_INSTALLED: $file"
  else
    code=$?
    echo "PROPOSAL_INSTALL_FAILED: $file (psql exit $code, log bytes $(wc -c < "$work/proposal.log"))"
    sed -n '1,50p' "$work/proposal.log" | cut -c1-350
    docker exec "$container" pg_isready -U postgres -d felipe_fixture || true
    exit 1
  fi
done
db -At -c "SELECT public.storefront_mp_schema_marker()" | grep -qx "felipe-mp-durable-v3"
echo "Six commerce SQL proposals installed on reconstructed PG17: PASS (Adão quota activation requires separate integration)"
db -At < "$target/tests/felipe-sql/transactional.sql" > "$work/assertions.log" 2>&1 || {
  echo "COMMERCE_SQL_ASSERTIONS_FAILED"
  sed -n '1,100p' "$work/assertions.log" | cut -c1-250;exit 1;
}
grep -qx 'FELIPE_PG17_ASSERTIONS_PASS' "$work/assertions.log"
echo "Commerce transactional PG17 assertions: PASS"
# Independently connected sessions competing for last SKU; no duplicate debit.
db -At -c "UPDATE public.variants SET stock=1 WHERE id='40000000-0000-4000-8000-000000000001'"
first="SELECT public.commerce_apply_stock_operation('20000000-0000-4000-8000-000000000001','online','felipe:race-sell-a','sale','[{\"variant_id\":\"40000000-0000-4000-8000-000000000001\",\"quantity\":1}]'::jsonb,'a0000000-0000-4000-8000-000000000001');"
second="SELECT public.commerce_apply_stock_operation('20000000-0000-4000-8000-000000000001','online','felipe:race-sell-b','sale','[{\"variant_id\":\"40000000-0000-4000-8000-000000000001\",\"quantity\":1}]'::jsonb,'a0000000-0000-4000-8000-000000000002');"
db -At -c "BEGIN; $first SELECT pg_sleep(1); COMMIT;" > "$work/first" & one=$!
db -At -c "$second" > "$work/second" & two=$!
wait "$one"; wait "$two"
grep -Eqx 'applied|insufficient' "$work/first"
grep -Eqx 'applied|insufficient' "$work/second"
cat "$work/first" "$work/second" | grep -cx 'applied' | grep -qx 1
cat "$work/first" "$work/second" | grep -cx 'insufficient' | grep -qx 1
db -At -c "SELECT stock FROM public.variants WHERE id='40000000-0000-4000-8000-000000000001'" | grep -qx 0
echo "Two independent PG17 connections, one last SKU: PASS"
