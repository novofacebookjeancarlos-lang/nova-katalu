#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" = true && -z "${DATABASE_URL:-}${PGHOST:-}${SUPABASE_DB_URL:-}" ]] || exit 2
root="$(git rev-parse --show-toplevel)"
cd "$root"
name="eva-integrated-pg-${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}"
work="$(mktemp -d)"; chmod 700 "$work"
trap 'docker rm -f "$name" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
docker run -d --rm --network none --name "$name" -e POSTGRES_PASSWORD=fixture-only -e POSTGRES_DB=eva_fixture postgres:17-bookworm >/dev/null
# pg_isready can succeed during image initialization before POSTGRES_DB exists.
# Wait for the final TCP listener and a real query to the synthetic database.
ready=0
for i in $(seq 1 60); do
 if docker exec -e PGPASSWORD=fixture-only "$name" psql -h 127.0.0.1 -U postgres -d eva_fixture -Atqc 'SELECT 1' 2>/dev/null | grep -qx 1; then ready=1; break; fi
 sleep 1
done
[ "$ready" = 1 ] || { echo 'Disposable database initialization failed'; exit 2; }
db(){ docker exec -i "$name" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d eva_fixture "$@"; }
db -At -c 'show server_version'
db -At -c "select current_setting('server_version_num')::int between 170000 and 179999" | grep -qx t
db < scripts/fundacao/pg-bootstrap.sql
db -c "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLES TO anon,authenticated,service_role"
db -At -c 'select id from eva_isolated.marker' | grep -qx synthetic-only
node scripts/fundacao/ledger.mjs . docs/fundacao/eva/canonical-ledger.json baseline-order > "$work/history"
while IFS= read -r file; do
 db --single-transaction --file=- < "supabase/migrations/$file" > "$work/log" 2>&1 || { echo "BASELINE_FAIL $file"; grep -E 'ERROR:|psql:.*:[0-9]+:' "$work/log" | cut -c1-240; exit 1; }
done < "$work/history"
echo 'BASELINE PASS'
db -At -F '|' < scripts/fundacao/schema-fingerprint.sql > "$work/baseline"
node scripts/fundacao/compare-schema.mjs "$work/baseline" docs/fundacao/eva/official-schema-fingerprint.json
node scripts/fundacao/verify-m09-migration-package.mjs install-order > "$work/proposals"
compat_fail=0
if bash scripts/fundacao/pg-m09-existing-data.sh "$name" "$work"; then echo "M09 upgrade compatibility PASS"; else compat_fail=1; echo "M09 upgrade compatibility FAIL"; fi
proposal_fail=0
installed=0
while read -r file blob; do
 echo "INSTALL $file $blob"
 # Last candidate is the combined finance projection. Reproduce its failure,
 # then diagnose independent modules on the rolled-back transaction only.
 if db --single-transaction --file=- < "$file" > "$work/log" 2>&1; then
   installed=$((installed+1))
 else
   echo "PROPOSAL_FAIL $file $blob"
   grep -E 'ERROR:|psql:.*:[0-9]+:' "$work/log" | cut -c1-240
   proposal_fail=1
   echo 'BLOCKED: dependent proposals not installed'; exit 1
 fi
done < "$work/proposals"
echo "INSTALLED $installed / $(wc -l < "$work/proposals")"
if [ "$proposal_fail" = 0 ]; then echo 'ALL PROPOSALS INSTALLED'; fi
db -At -c "select n.nspname,count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and n.nspname in ('public','billing_private','commercial_private','control_private','legal_private','personalized_private') group by n.nspname order by 1"
db -At -c "select n.nspname||'.'||c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and n.nspname in ('billing_private','commercial_private','public') and not c.relrowsecurity"
db -At -c "select count(*) from pg_constraint where not convalidated and connamespace in (select oid from pg_namespace where nspname in ('public','billing_private','commercial_private'))"
# Validate the freshly installed release follow-up before functional fixtures
# intentionally enable sandbox add-on sales in public.addon_catalog.
followup="$(node scripts/fundacao/verify-m09-migration-package.mjs release-followup)"
db --single-transaction --file=- < "$followup"
db -At -c 'select public.katalu_upgrades_release_marker()' | grep -qx 'upgrades-20261203131000' || { echo 'Release upgrade marker FAIL before fixtures'; exit 1; }
db -At -c 'select not exists(select 1 from billing_private.accounts where production_sales_approved)' | grep -qx t || { echo 'Production sales gate FAIL before fixtures'; exit 1; }
echo 'Release follow-up and initial sale gates PASS'
db < scripts/fundacao/pg-fixture.sql
rpc_fail=0
if db -At -F '|' < scripts/fundacao/rpc-acl-negative.sql > "$work/rpc"; then cat "$work/rpc"; echo "RPC probes completed; manual review required"; else rpc_fail=1; echo "RPC probes FAILED"; fi
# Test strict isolation after all proposal installations. Current baseline probe is expected false after session patch.
db -At < scripts/fundacao/pg-negative.sql > "$work/negative"
grep -qx 'revoked_session_admin_allowed=false' "$work/negative"
db < scripts/fundacao/pg-proposed-security.sql
echo 'INTEGRATED NEGATIVE TESTS PASS'
functional_fail=0
(source scripts/fundacao/pg-functional-04.sh) || functional_fail=1
if bash tests/roberto-queue-volume.pg17.sh "$name" "$work"; then echo "Roberto volume PASS"; else functional_fail=1; echo "Roberto volume FAIL"; fi
journey_fail=0
if bash scripts/fundacao/pg-commercial-journey.sh "$name" "$work"; then echo "Commercial journey PASS"; else journey_fail=1; echo "Commercial journey FAIL"; fi
db < scripts/fundacao/pg-totp-fixture.sql
phase2="$(node scripts/fundacao/verify-m09-migration-package.mjs phase2)"
test "$(git hash-object "$phase2")" = 6eff47a2a938a45dcf5b99983d6329b870ef638c
echo "INSTALL phase2 $phase2"
db --single-transaction --file=- < "$phase2"
db --single-transaction --file=- < docs/reconstrucao/roberto/webhook-admission.candidate.sql
if node tests/roberto-http-pg17.mjs "$name"; then echo "Roberto HTTP PASS"; else functional_fail=1; echo "Roberto HTTP FAIL"; fi
db < scripts/fundacao/pg-totp-negative.sql
echo 'INTEGRATED TOTP PHASE 2 PASS'
privileged_fail=0
if db < scripts/fundacao/pg-m09-privileged.sql; then echo "M09 privileged ACL PASS"; else privileged_fail=1; echo "M09 privileged ACL FAIL"; fi
media_fail=0
if [ "$journey_fail" = 0 ]; then
 if db < scripts/fundacao/pg-m09-media-public.sql; then echo "M09 public media parity PASS"; else media_fail=1; echo "M09 public media parity FAIL"; fi
else media_fail=1; echo "M09 public media parity BLOCKED by journey"; fi
db -At -c 'select not exists(select 1 from billing_private.accounts where production_sales_approved)' | grep -qx t || { echo 'Production sales gate FAIL after fixtures'; exit 1; }
db -At -F '|' < scripts/fundacao/m09-installed-schema.sql > "${RUNNER_TEMP:?}/eva-m09-schema.tsv"
db -At -F '|' < scripts/fundacao/m09-privileged-inventory.sql > "$RUNNER_TEMP/eva-m09-privileged.tsv"
recovery_fail=0
if bash scripts/fundacao/pg-integrated-recovery.sh "$name" "$work"; then echo 'Full candidate recovery PASS'; else recovery_fail=1; echo 'Full candidate recovery FAIL'; fi
[ "$proposal_fail" = 0 ] && [ "$rpc_fail" = 0 ] && [ "$functional_fail" = 0 ] && [ "$recovery_fail" = 0 ] && [ "$journey_fail" = 0 ] && [ "$compat_fail" = 0 ] && [ "$privileged_fail" = 0 ] && [ "$media_fail" = 0 ]
