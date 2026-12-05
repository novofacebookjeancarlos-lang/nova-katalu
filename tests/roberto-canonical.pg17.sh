#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" = true && -z "${DATABASE_URL:-}${PGHOST:-}${PGSERVICE:-}${SUPABASE_DB_URL:-}" ]] || exit 2
root="$(git rev-parse --show-toplevel)"
cd "$root"
test "$(git -C adao-candidate rev-parse HEAD)" = 7ab45a5572efa6885380f1bdc9dd4c3f09683f53
name="roberto-canonical-${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}"
work="$(mktemp -d)"; chmod 700 "$work"
trap 'docker rm -f "$name" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
docker run -d --rm --network none --name "$name" -e POSTGRES_PASSWORD=fixture-only -e POSTGRES_DB=eva_fixture postgres:17-bookworm >/dev/null
ready=0
for i in $(seq 1 60); do
 if docker exec -e PGPASSWORD=fixture-only "$name" psql -h 127.0.0.1 -U postgres -d eva_fixture -Atqc 'SELECT 1' 2>/dev/null | grep -qx 1; then ready=1; break; fi
 sleep 1
done
test "$ready" = 1
db(){ docker exec -i "$name" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d eva_fixture "$@"; }
db -At -c "select current_setting('server_version_num')::int between 170000 and 179999" | grep -qx t
db < scripts/fundacao/pg-bootstrap.sql
db -c 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLES TO anon,authenticated,service_role'
db -At -c 'select id from eva_isolated.marker' | grep -qx synthetic-only
node scripts/fundacao/ledger.mjs . docs/fundacao/eva/canonical-ledger.json baseline-order > "$work/history"
while IFS= read -r f; do db --single-transaction --file=- < "supabase/migrations/$f" >"$work/log" 2>&1 || { echo "BASELINE_FAIL $f"; cat "$work/log"; exit 1; }; done < "$work/history"
db <<'SQL'
ALTER TABLE auth.sessions ADD COLUMN aal text;
ALTER TABLE auth.sessions ADD COLUMN not_after timestamptz;
ALTER TABLE auth.sessions ADD COLUMN factor_id uuid;
CREATE TABLE auth.mfa_factors(id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES auth.users(id),factor_type text,status text);
SQL
node scripts/fundacao/verify-m09-migration-package.mjs install-order > "$work/order"
while read -r file blob; do db --single-transaction --file=- < "$file" >/dev/null; done < "$work/order"
phase2="$(node scripts/fundacao/verify-m09-migration-package.mjs phase2)"
db --single-transaction --file=- < "$phase2" >/dev/null
followup="$(node scripts/fundacao/verify-m09-migration-package.mjs release-followup)"
db --single-transaction --file=- < "$followup" >/dev/null
db --single-transaction --file=- < docs/reconstrucao/roberto/webhook-admission.candidate.sql
for f in adao-candidate/docs/reconstrucao/adao/0*.pg17.sql; do echo "INSTALL $f"; db --file=- < "$f"; done
for f in bundle-financial-terms bundle-provider-intent bundle-group-activation bundle-fenced-writer bundle-recurrence bundle-control ai-finance; do echo "INSTALL $f"; db --file=- < "docs/reconstrucao/roberto/$f.candidate.sql"; done
db -At -c 'select public.billing_commercial_release_marker()' | grep -qx 'roberto-adao-atomic-v3'
node tests/roberto-canonical-http-pg17.mjs "$name"
db < tests/roberto-canonical.pg17.sql
db < tests/roberto-ai-paid.pg17.sql
db < tests/roberto-renewal-group.pg17.sql
db < tests/roberto-plan-cancellation.pg17.sql
bash tests/roberto-renewal-race.pg17.sh "$name" "$work"
echo 'CANONICAL FINANCIAL PG17 PASS'
