#!/usr/bin/env bash
# Populate reconstructed history BEFORE installing the 19 candidate files.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" = true && -z "${DATABASE_URL:-}${PGHOST:-}${PGSERVICE:-}${SUPABASE_DB_URL:-}" ]] || exit 2
name="${1:?container}";work="${2:?temporary directory}"
[[ "$name" = eva-integrated-pg-* && -d "$work" ]] || exit 2
[[ "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$name")" = none ]]
db(){ docker exec -i "$name" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d eva_m09_existing "$@"; }
docker exec "$name" createdb -U postgres -T eva_fixture eva_m09_existing
db -At -c 'select id from eva_isolated.marker' | grep -qx synthetic-only
db < scripts/fundacao/pg-fixture.sql
db -At < scripts/fundacao/pg-m09-preserved-rows.sql > "$work/m09-before"
while read -r file blob; do
 test "$(git hash-object "$file")" = "$blob"
 db --single-transaction --file=- < "$file" >/dev/null
done < "$work/proposals"
db < scripts/fundacao/pg-totp-fixture.sql
phase2="$(node scripts/fundacao/verify-m09-migration-package.mjs phase2)"
db --single-transaction --file=- < "$phase2" >/dev/null
db -At < scripts/fundacao/pg-m09-preserved-rows.sql > "$work/m09-after"
cmp "$work/m09-before" "$work/m09-after"
db -At -c "select public.store_access_allowed('20000000-0000-4000-8000-000000000001') is false" | grep -qx t
db --single-transaction --file=- < docs/reconstrucao/roberto/webhook-admission.candidate.sql
db < scripts/fundacao/pg-m09-privileged.sql
echo 'M09 existing-data compatibility PASS: 19 files, preserved synthetic existing stores/products/stock/order/charges, unpaid access denied'
