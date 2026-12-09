#!/usr/bin/env bash
# Only local, disposable PostgreSQL 17. No hosted credentials or network.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" = true && -z "${DATABASE_URL:-}${PGHOST:-}${PGSERVICE:-}${SUPABASE_DB_URL:-}${PGPASSWORD:-}" ]] || exit 2
cd "$(git rev-parse --show-toplevel)"
proof="${RUNNER_TEMP:?}/reconstruction-proof"; mkdir -m 700 -p "$proof"
name="eva-reconstruction-pg-${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}"
trap 'docker rm -f "$name" >/dev/null 2>&1 || true' EXIT
docker run -d --rm --network none --name "$name" -e POSTGRES_PASSWORD=fixture-only -e POSTGRES_DB=eva_fixture postgres:17-bookworm >/dev/null
ready=0
for i in $(seq 1 60); do
 if docker exec -e PGPASSWORD=fixture-only "$name" psql -h 127.0.0.1 -U postgres -d eva_fixture -Atqc 'SELECT 1' 2>/dev/null | grep -qx 1; then ready=1; break; fi
 sleep 1
done
[[ "$ready" = 1 && "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$name")" = none ]]
db_name=eva_fixture
db(){ docker exec -i "$name" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$db_name" "$@"; }
db -Atqc "select current_setting('server_version_num')::int between 170000 and 179999" | grep -qx t
db < scripts/fundacao/pg-bootstrap.sql
db -c "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLES TO anon,authenticated,service_role"
db -Atqc 'select id from eva_isolated.marker' | grep -qx synthetic-only
node scripts/reconstrucao/verify.mjs --order > "$proof/migration-order.txt"
protected(){
 docker exec "$name" pg_dump -U postgres -d eva_fixture --schema-only --schema=auth --schema=storage | sed -E '/^\\(un)?restrict [[:alnum:]]+$/d'
 db -Atqc "select extname||'|'||extversion||'|'||nspname from pg_extension join pg_namespace on extnamespace=pg_namespace.oid order by 1"
}
capture_metadata(){
 local label="$1" prefix=""
 [[ "$label" == baseline ]] && prefix=baseline-
 db -Atqc "select nspname from pg_namespace where nspname not in ('pg_catalog','information_schema','auth','storage','extensions','eva_isolated') and nspname not like 'pg_%' order by nspname COLLATE \"C\"" > "$proof/${prefix}schemas.txt"
 local csv
 csv="$(paste -sd, "$proof/${prefix}schemas.txt")"
 [[ "$csv" =~ ^[a-z][a-z0-9_]*(,[a-z][a-z0-9_]*)*$ ]]
 db -At -F '|' -c "SET eva.application_schemas='$csv'" -f - < scripts/reconstrucao/schema-fingerprint.sql > "$proof/${prefix}schema-fingerprint.tsv"
 db -At -F '|' -c "SET eva.application_schemas='$csv'" -f - < scripts/reconstrucao/privileged-inventory.sql > "$proof/${prefix}privileged.tsv"
}
count=0
materialized="$(node -p 'require("./docs/reconstrucao/eva/integration.json").transition.length')"
while IFS= read -r -u 3 file; do
 if [[ "$file" == 20261204200018_m09_eva_19.sql ]]; then
  db <<'SQL'
ALTER TABLE auth.sessions ADD COLUMN IF NOT EXISTS aal text;
ALTER TABLE auth.sessions ADD COLUMN IF NOT EXISTS not_after timestamptz;
ALTER TABLE auth.sessions ADD COLUMN IF NOT EXISTS factor_id uuid;
CREATE TABLE IF NOT EXISTS auth.mfa_factors(id uuid primary key,user_id uuid not null references auth.users(id),factor_type text,status text);
CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('aal',current_setting('request.jwt.claim.aal',true),'session_id',current_setting('request.jwt.claim.session_id',true),'exp',current_setting('request.jwt.claim.exp',true)) $$;
SQL
 fi
 echo "REPLAY $file"
 db --single-transaction --file=- < "supabase/migrations/$file"
 count=$((count+1))
 if [[ "$count" = 124 ]]; then protected > "$proof/protected-before.txt"; capture_metadata baseline; fi
done 3< "$proof/migration-order.txt"
if [[ "${1:-}" == --joint-preview ]]; then
 source scripts/reconstrucao/pg-joint-preview.sh
 joint_install
elif [[ "${1:-}" != --final && "$materialized" = 0 ]]; then
 node scripts/reconstrucao/verify.mjs --preview-order > "$proof/preview-order.txt"
 while IFS= read -r proposal; do
  [[ -n "$proposal" ]] || continue
  echo "PREVIEW (not a migration) $proposal"
  db --single-transaction --file=- < "$proposal"
 done < "$proof/preview-order.txt"
fi
# Candidate schedule is tested in the disposable replay before production registration.
if ! grep -q '_scheduled_trial_billing.sql
if [[ "${1:-}" == --joint-preview || "${1:-}" == --final || "$materialized" != 0 ]]; then
 node scripts/reconstrucao/verify-protected-transition.mjs "$proof/protected-before.txt" "$proof/protected-after.txt" "$proof/protected-expected.txt"
 db --file=- < tests/reconstrucao-protected-signup.pg17.sql
else
 cmp "$proof/protected-before.txt" "$proof/protected-after.txt"
fi
mapfile -t schemas < <(db -Atqc "select nspname from pg_namespace where nspname not in ('pg_catalog','information_schema','auth','storage','extensions','eva_isolated') and nspname not like 'pg_%' order by nspname")
args=()
for schema in "${schemas[@]}"; do args+=("--schema=$schema"); done
docker exec "$name" pg_dump -U postgres -d eva_fixture --schema-only "${args[@]}" > "$proof/schema.sql"
capture_metadata final
db -At -F '|' < scripts/reconstrucao/rpc-inventory.sql > "$proof/rpc.tsv"
git rev-parse HEAD > "$proof/sha"
git rev-parse 'HEAD^{tree}' > "$proof/tree"
sha256sum "$proof/schema.sql" "$proof/schema-fingerprint.tsv" "$proof/privileged.tsv" "$proof/rpc.tsv" > "$proof/checksums.txt"
echo "PG17 canonical replay PASS ($count files, protected Auth/Storage/extensions verified); synthetic only"

# The installed migration is now part of the canonical replay, not a proposal.
# Assert the new policy on that exact schema before fixture scenarios
# publish their own synthetic prices.
if grep -Fxq '20261209180504_core_simple_commercial_launch.sql' "$proof/migration-order.txt"; then
 db --file=- < tests/reconstrucao-core-plan-domain.pg17.sql
 db --file=- < tests/reconstrucao-core-trial-conversion.pg17.sql
 db --file=- < tests/reconstrucao-scheduled-trial-billing.pg17.sql
 env -i PATH="$PATH" HOME="$HOME" CI=true GITHUB_ACTIONS=true node tests/roberto-trial-billing-http-pg17.mjs "$name" </dev/null
 echo "Core installed migration: synthetic PG17 PASS" | tee "$proof/core-candidate.txt"
fi
if [[ "${1:-}" == --joint-preview || ( "${1:-}" != --final && "$materialized" != 0 ) ]]; then
 db < scripts/reconstrucao/schema-invariants.sql
 db --file=- < tests/reconstrucao-control-live-mfa.pg17.sql
 db --file=- < tests/reconstrucao-eva-final-boundaries.pg17.sql
 if [[ "${1:-}" != --joint-preview ]]; then
  env -i PATH="$PATH" HOME="$HOME" CI=true GITHUB_ACTIONS=true node tests/roberto-canonical-http-pg17.mjs "$name" </dev/null

 fi
 bash scripts/reconstrucao/run-canonical-domain-tests.sh "$name" "$proof"
 mkdir -p "$proof/renewal-race"
 bash tests/roberto-renewal-race.pg17.sh "$name" "$proof/renewal-race" </dev/null
elif [[ "${1:-}" != --final ]]; then
 node scripts/reconstrucao/verify.mjs --preview-tests > "$proof/preview-tests.txt"
 while IFS= read -r test; do
  [[ -n "$test" ]] || continue
  echo "PREVIEW SQL TEST $test"
  db --file=- < "$test"
 done < "$proof/preview-tests.txt"
else
 db < scripts/reconstrucao/schema-invariants.sql
 node scripts/reconstrucao/verify.mjs --final --test-plan > "$proof/test-plan.tsv"
 mkdir -m 700 "$proof/pg-test-work"
 while IFS=$'\t' read -r -u 3 runner path; do
  case "$runner" in
   pg-sql) db --file=- < "$path";;
   pg-shell) env -i PATH="$PATH" HOME="$HOME" CI=true GITHUB_ACTIONS=true bash "$path" "$name" "$proof/pg-test-work" </dev/null;;
   pg-node) env -i PATH="$PATH" HOME="$HOME" CI=true GITHUB_ACTIONS=true node "$path" "$name" </dev/null;;
   *) continue;;
  esac
  printf '%s\t%s\tPASS\n' "$runner" "$path" >> "$proof/pg-tests.tsv"
 done 3< "$proof/test-plan.tsv"
fi

# The same logical recovery gate runs in assembly and on the final candidate.
# Joint preview is review-only; the canonical candidate owns the recovery proof.
if [[ "$materialized" != 0 && "${1:-}" != --joint-preview ]]; then
 # Keep independent proof collection running if one new gate fails. Never
 # accept a candidate unless BOTH return success.
 mp_status=0; recovery_status=0
 if [[ "${1:-}" != --final ]]; then
  env -i PATH="$PATH" HOME="$HOME" CI=true GITHUB_ACTIONS=true node tests/eva-mp-checkout-pg17.mjs "$name" </dev/null 2>&1 | tee "$proof/mp-checkout.log" || mp_status=$?
 else
  grep -Fx $'pg-node\ttests/eva-mp-checkout-pg17.mjs\tPASS' "$proof/pg-tests.tsv" >/dev/null || mp_status=$?
 fi
 bash scripts/reconstrucao/pg-recovery.sh "$name" "$proof" || recovery_status=$?
 printf 'mp_checkout\t%s\npg_recovery\t%s\n' "$mp_status" "$recovery_status" > "$proof/independent-test-status.tsv"
 [[ "$mp_status" = 0 && "$recovery_status" = 0 ]]
fi
 "$proof/migration-order.txt"; then
 db --file=- < docs/reconstrucao/eva/scheduled-trial-billing.pg17.sql
fi
protected > "$proof/protected-after.txt"
if [[ "${1:-}" == --joint-preview || "${1:-}" == --final || "$materialized" != 0 ]]; then
 node scripts/reconstrucao/verify-protected-transition.mjs "$proof/protected-before.txt" "$proof/protected-after.txt" "$proof/protected-expected.txt"
 db --file=- < tests/reconstrucao-protected-signup.pg17.sql
else
 cmp "$proof/protected-before.txt" "$proof/protected-after.txt"
fi
mapfile -t schemas < <(db -Atqc "select nspname from pg_namespace where nspname not in ('pg_catalog','information_schema','auth','storage','extensions','eva_isolated') and nspname not like 'pg_%' order by nspname")
args=()
for schema in "${schemas[@]}"; do args+=("--schema=$schema"); done
docker exec "$name" pg_dump -U postgres -d eva_fixture --schema-only "${args[@]}" > "$proof/schema.sql"
capture_metadata final
db -At -F '|' < scripts/reconstrucao/rpc-inventory.sql > "$proof/rpc.tsv"
git rev-parse HEAD > "$proof/sha"
git rev-parse 'HEAD^{tree}' > "$proof/tree"
sha256sum "$proof/schema.sql" "$proof/schema-fingerprint.tsv" "$proof/privileged.tsv" "$proof/rpc.tsv" > "$proof/checksums.txt"
echo "PG17 canonical replay PASS ($count files, protected Auth/Storage/extensions verified); synthetic only"

# The installed migration is now part of the canonical replay, not a proposal.
# Assert the new policy on that exact schema before fixture scenarios
# publish their own synthetic prices.
if grep -Fxq '20261209180504_core_simple_commercial_launch.sql' "$proof/migration-order.txt"; then
 db --file=- < tests/reconstrucao-core-plan-domain.pg17.sql
 db --file=- < tests/reconstrucao-core-trial-conversion.pg17.sql
 echo "Core installed migration: synthetic PG17 PASS" | tee "$proof/core-candidate.txt"
fi
if [[ "${1:-}" == --joint-preview || ( "${1:-}" != --final && "$materialized" != 0 ) ]]; then
 db < scripts/reconstrucao/schema-invariants.sql
 db --file=- < tests/reconstrucao-control-live-mfa.pg17.sql
 db --file=- < tests/reconstrucao-eva-final-boundaries.pg17.sql
 if [[ "${1:-}" != --joint-preview ]]; then
  env -i PATH="$PATH" HOME="$HOME" CI=true GITHUB_ACTIONS=true node tests/roberto-canonical-http-pg17.mjs "$name" </dev/null

 fi
 bash scripts/reconstrucao/run-canonical-domain-tests.sh "$name" "$proof"
 mkdir -p "$proof/renewal-race"
 bash tests/roberto-renewal-race.pg17.sh "$name" "$proof/renewal-race" </dev/null
elif [[ "${1:-}" != --final ]]; then
 node scripts/reconstrucao/verify.mjs --preview-tests > "$proof/preview-tests.txt"
 while IFS= read -r test; do
  [[ -n "$test" ]] || continue
  echo "PREVIEW SQL TEST $test"
  db --file=- < "$test"
 done < "$proof/preview-tests.txt"
else
 db < scripts/reconstrucao/schema-invariants.sql
 node scripts/reconstrucao/verify.mjs --final --test-plan > "$proof/test-plan.tsv"
 mkdir -m 700 "$proof/pg-test-work"
 while IFS=$'\t' read -r -u 3 runner path; do
  case "$runner" in
   pg-sql) db --file=- < "$path";;
   pg-shell) env -i PATH="$PATH" HOME="$HOME" CI=true GITHUB_ACTIONS=true bash "$path" "$name" "$proof/pg-test-work" </dev/null;;
   pg-node) env -i PATH="$PATH" HOME="$HOME" CI=true GITHUB_ACTIONS=true node "$path" "$name" </dev/null;;
   *) continue;;
  esac
  printf '%s\t%s\tPASS\n' "$runner" "$path" >> "$proof/pg-tests.tsv"
 done 3< "$proof/test-plan.tsv"
fi

# The same logical recovery gate runs in assembly and on the final candidate.
# Joint preview is review-only; the canonical candidate owns the recovery proof.
if [[ "$materialized" != 0 && "${1:-}" != --joint-preview ]]; then
 # Keep independent proof collection running if one new gate fails. Never
 # accept a candidate unless BOTH return success.
 mp_status=0; recovery_status=0
 if [[ "${1:-}" != --final ]]; then
  env -i PATH="$PATH" HOME="$HOME" CI=true GITHUB_ACTIONS=true node tests/eva-mp-checkout-pg17.mjs "$name" </dev/null 2>&1 | tee "$proof/mp-checkout.log" || mp_status=$?
 else
  grep -Fx $'pg-node\ttests/eva-mp-checkout-pg17.mjs\tPASS' "$proof/pg-tests.tsv" >/dev/null || mp_status=$?
 fi
 bash scripts/reconstrucao/pg-recovery.sh "$name" "$proof" || recovery_status=$?
 printf 'mp_checkout\t%s\npg_recovery\t%s\n' "$mp_status" "$recovery_status" > "$proof/independent-test-status.tsv"
 [[ "$mp_status" = 0 && "$recovery_status" = 0 ]]
fi
