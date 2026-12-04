#!/usr/bin/env bash
# This script deliberately has NO connection-string argument. Only a new, networkless container.
set -euo pipefail
target="$(realpath "$1")"
harness="$(cd "$(dirname "$0")" && pwd)"
[ "${GITHUB_ACTIONS:-}" = true ] || { echo 'GitHub ephemeral runner required'; exit 2; }
[ -z "${DATABASE_URL:-}${PGHOST:-}${PGSERVICE:-}${SUPABASE_DB_URL:-}" ] || { echo 'External DB settings forbidden'; exit 2; }
work="$(mktemp -d)"
chmod 700 "$work"
container="eva-pg-${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}"
cleanup(){ docker rm -f "$container" >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT
docker run --rm -d --network none --name "$container" -e POSTGRES_PASSWORD=eva-synthetic-only -e POSTGRES_DB=eva_fixture postgres:17-bookworm >/dev/null
for i in $(seq 1 60); do docker exec "$container" pg_isready -U postgres -d eva_fixture >/dev/null 2>&1 && break; sleep 1; done
db(){ docker exec -i "$container" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$1" "${@:2}"; }
db eva_fixture -c 'SELECT current_setting('"'server_version_num'"')::int BETWEEN 170000 AND 179999' -At | grep -qx t
db eva_fixture < "$harness/pg-bootstrap.sql"
db eva_fixture -At -c 'SELECT id FROM eva_isolated.marker' | grep -qx synthetic-only
node "$harness/ledger.mjs" "$target" "$harness/../../docs/fundacao/eva/canonical-ledger.json" order > "$work/order"
while IFS= read -r f; do
  echo "Apply candidate $f"
  db eva_fixture --single-transaction --file=- < "$target/supabase/migrations/$f" > "$work/last" 2>&1 || { echo "DDL failure: $f"; sed -n '/^ERROR:/p' "$work/last" | cut -c1-200; exit 1; }
done < "$work/order"
echo 'DDL reconstruction: PASS'
db eva_fixture -At -F '|' < "$harness/schema-fingerprint.sql" > "$work/schema.before"
node "$harness/compare-schema.mjs" "$work/schema.before" "$harness/../../docs/fundacao/eva/official-schema-fingerprint.json" || schema_drift=1
db eva_fixture -At -F '|' < "$harness/schema-object-fingerprint.sql" > "$work/objects.baseline"
diff -u "$harness/../../docs/fundacao/eva/official-schema-objects-02.tsv" "$work/objects.baseline" > "$work/official.diff" || true
echo 'Official versus reconstructed object fingerprints (first 80 changed rows):'
sed -n '/^[+-][a-z]/p' "$work/official.diff" | sed -n '1,80p'
db eva_fixture < "$harness/pg-fixture.sql"
db eva_fixture -At < "$harness/pg-negative.sql" > "$work/negative"
grep 'revoked_session_admin_allowed=' "$work/negative"
grep -q 'revoked_session_admin_allowed=false' "$work/negative" || revocation_risk=1
echo 'SQL tenant and MFA assertions: PASS'
# Two independent psql sessions race for the final item. Only one UPDATE may win.
race="UPDATE public.variants SET stock=stock-1 WHERE id='40000000-0000-4000-8000-000000000001' AND stock>0 RETURNING stock;"
db eva_fixture -At -c "BEGIN; $race SELECT pg_sleep(1); COMMIT;" > "$work/a" & a=$!
db eva_fixture -At -c "$race" > "$work/b" & b=$!
wait "$a"; wait "$b"
[ "$(cat "$work/a" "$work/b" | grep -cx 0)" = 1 ]
db eva_fixture -At -c "SELECT stock FROM public.variants WHERE id='40000000-0000-4000-8000-000000000001'" | grep -qx 0
echo 'Concurrent final-stock invariant: PASS (SQL primitive, not checkout)'
# Compare the actual pre-dump schema, not the pre-fixture schema.
db eva_fixture -At -F '|' < "$harness/schema-fingerprint.sql" > "$work/schema.predump"
db eva_fixture -At -F '|' < "$harness/schema-object-fingerprint.sql" > "$work/objects.predump"
# Backup only inside ephemeral job. Dump never printed or uploaded.
docker exec "$container" pg_dump -U postgres -Fc eva_fixture > "$work/fixture.dump"
sha256sum "$work/fixture.dump" > "$work/checksum"
sha256sum -c "$work/checksum" >/dev/null
docker exec "$container" createdb -U postgres eva_restore
docker exec -i "$container" pg_restore -U postgres --exit-on-error -d eva_restore < "$work/fixture.dump"
db eva_restore -At -F '|' < "$harness/schema-fingerprint.sql" > "$work/schema.after"
db eva_restore -At -F '|' < "$harness/schema-object-fingerprint.sql" > "$work/objects.after"
if cmp -s "$work/schema.predump" "$work/schema.after" && cmp -s "$work/objects.predump" "$work/objects.after"; then
  echo 'Synthetic restore schema: PASS'
else
  echo 'Synthetic restore schema: FAIL'
  diff -u "$work/objects.predump" "$work/objects.after" > "$work/restore.diff" || true
  sed -n '/^[+-][a-z]/p' "$work/restore.diff" | sed -n '1,80p'
  restore_schema=1
fi
for database in eva_fixture eva_restore; do
  db "$database" -At < "$harness/fixture-fingerprint.sql" > "$work/$database.data"
done
if cmp -s "$work/eva_fixture.data" "$work/eva_restore.data"; then echo 'Synthetic restored fixture data: PASS'; else echo 'Synthetic restored fixture data: FAIL'; restore_data=1; fi
node "$harness/object-restore.mjs" || restore_objects=1
if db eva_restore --single-transaction --file=- < "$harness/../../docs/fundacao/eva/proposed-control-session-media.sql" && db eva_restore < "$harness/pg-proposed-security.sql"; then
  echo 'Candidate session and Storage negative tests: PASS'
else
  echo 'Candidate session and Storage negative tests: FAIL'; candidate_failed=1
fi
[ "${schema_drift:-0}" = 0 ] && [ "${revocation_risk:-0}" = 0 ] && [ "${restore_schema:-0}" = 0 ] && [ "${restore_data:-0}" = 0 ] && [ "${restore_objects:-0}" = 0 ] && [ "${candidate_failed:-0}" = 0 ]
