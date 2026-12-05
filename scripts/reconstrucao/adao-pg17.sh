#!/usr/bin/env bash
# New Katáluu commercial kernel. GitHub disposable PostgreSQL 17 ONLY.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == "true" ]] || { echo 'CI_ONLY'; exit 2; }
[[ -z "${DATABASE_URL:-}${PGHOST:-}${PGSERVICE:-}${SUPABASE_DB_URL:-}" ]] || { echo 'OFFICIAL_DATABASE_FORBIDDEN'; exit 2; }
root="$(pwd)"; temp="$(mktemp -d)"; chmod 700 "$temp"
pg="adao-reconstruction-${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}"
cleanup(){ docker rm -f "$pg" >/dev/null 2>&1 || :; rm -rf "$temp"; }
trap cleanup EXIT
docker run -d --rm --network none --name "$pg" -e POSTGRES_PASSWORD=synthetic-only -e POSTGRES_DB=reconstruction postgres:17-bookworm >/dev/null
# pg_isready can return ready during postgres bootstrap's temporary server;
# wait for the FINAL postmaster (not the initdb server about to shut down).
for i in $(seq 1 90); do
  if docker exec "$pg" sh -c 'test -f /var/lib/postgresql/data/PG_VERSION' 2>/dev/null &&
     docker exec "$pg" pg_isready -U postgres -d reconstruction >/dev/null 2>&1 &&
     docker logs "$pg" 2>&1 | grep -q 'database system is ready to accept connections' &&
     docker exec "$pg" psql -X -At -U postgres -d reconstruction -c "SELECT 1" 2>/dev/null | grep -qx 1; then
    sleep 2
    if docker exec "$pg" psql -X -At -U postgres -d reconstruction -c "SELECT 1" 2>/dev/null | grep -qx 1; then break; fi
  fi
  sleep 1
  if [[ "$i" -eq 90 ]]; then docker logs "$pg" >&2; exit 1; fi
done
db(){ docker exec -i "$pg" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d reconstruction "$@"; }
db -At -c "SELECT current_setting('server_version_num')::int BETWEEN 170000 AND 179999" | grep -qx t
db < "$root/scripts/fundacao/pg-bootstrap.sql"
db -c 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLES TO anon,authenticated,service_role'
node "$root/scripts/fundacao/ledger.mjs" "$root" "$root/docs/fundacao/eva/canonical-ledger.json" baseline-order > "$temp/order"
while IFS= read -r migration; do
  db --single-transaction --file=- < "$root/supabase/migrations/$migration" >/dev/null
done < "$temp/order"
# M09 was installed on main after the historical baseline; replay in the
# notarized order, preserving all historical migration files untouched.
# A real Supabase Auth installation provides this table/columns before M09 phase2.
db <<'SQL'
ALTER TABLE auth.sessions ADD COLUMN aal text;
ALTER TABLE auth.sessions ADD COLUMN not_after timestamptz;
ALTER TABLE auth.sessions ADD COLUMN factor_id uuid;
CREATE TABLE auth.mfa_factors(id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES auth.users(id),factor_type text,status text);
SQL
node "$root/scripts/fundacao/verify-m09-migration-package.mjs" install-order > "$temp/m09-order"
while read -r migration blob; do
  db --single-transaction --file=- < "$root/$migration" >/dev/null
done < "$temp/m09-order"
phase2="$(node "$root/scripts/fundacao/verify-m09-migration-package.mjs" phase2)"
db --single-transaction --file=- < "$root/$phase2" >/dev/null
followup="$(node "$root/scripts/fundacao/verify-m09-migration-package.mjs" release-followup)"
db --single-transaction --file=- < "$root/$followup" >/dev/null
echo 'PG17 canonical installed M09 schema: PASS'
for n in 01-commercial-canonical-schema 02-commercial-quote-contract 03-commercial-authority 04-commercial-control 05-retire-legacy-commercial; do
  echo "Compile Adão definitive: $n"
  db --single-transaction --file=- < "$root/docs/reconstrucao/adao/$n.pg17.sql" >/dev/null
done
echo 'PG17 definitive commercial schema and RPC compile: PASS'
db < "$root/scripts/fundacao/pg-fixture.sql"
db < "$root/tests/reconstrucao-adao.pg17.sql"
echo 'PG17 canonical priced offers, quote, access and control security: PASS'
db < "$root/tests/reconstrucao-adao-financial.pg17.sql"
echo 'PG17 Roberto fenced initial payment and atomic full-basket activation: PASS'
db < "$root/tests/reconstrucao-adao-changes.pg17.sql"
echo 'PG17 scheduled reduction, independent prorata quotes, two equal charges and denied unpaid rights: PASS'
db < "$root/tests/reconstrucao-adao-refund.pg17.sql"
echo 'PG17 exact base payment reversal with retained audited items: PASS'
db < "$root/tests/reconstrucao-adao-trial.pg17.sql"
echo 'PG17 single 30-day consented trial, duplicate prevention and revocation: PASS'
