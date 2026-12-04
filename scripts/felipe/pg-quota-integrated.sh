#!/usr/bin/env bash
# Felipe M07, exact Eva+Roberto+Adão+Felipe candidate SQL in disposable PG17.
# A synthetic paid plan tests only quota atomicity, NEVER financial authorization.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true ]] || { echo 'GH_RUNNER_REQUIRED'; exit 2; }
[[ -z "${DATABASE_URL:-}${PGHOST:-}${PGSERVICE:-}${SUPABASE_DB_URL:-}" ]] || { echo 'EXTERNAL_DB_FORBIDDEN'; exit 2; }
root="$(realpath "${1:?merged root required}")"
name="felipe-quota-${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}"
work="$(mktemp -d)"
chmod 700 "$work"
cleanup(){ docker rm -f "$name" >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT
docker run -d --rm --network none --name "$name" \
 -e POSTGRES_PASSWORD=synthetic-only -e POSTGRES_DB=quota_fixture postgres:17-bookworm >/dev/null
ready=0
for i in $(seq 1 65); do
 if docker exec -e PGPASSWORD=synthetic-only "$name" \
  psql -h 127.0.0.1 -U postgres -d quota_fixture -Atqc 'SELECT 1' 2>/dev/null | grep -qx 1; then
  ready=1;break
 fi
 sleep 1
done
[[ "$ready" == 1 ]] || { echo 'PG17_INIT_FAILURE'; exit 1; }
db(){ docker exec -i "$name" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d quota_fixture "$@"; }
db -Atc "SELECT current_setting('server_version_num')::int BETWEEN 170000 AND 179999" | grep -qx t
db < "$root/scripts/fundacao/pg-bootstrap.sql"
db -c "ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS deleted_at timestamptz"
db -c "ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS is_anonymous boolean NOT NULL DEFAULT false"
db -c "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLES TO anon,authenticated,service_role"
node "$root/scripts/fundacao/ledger.mjs" "$root" "$root/docs/fundacao/eva/canonical-ledger.json" order > "$work/migrations"
count=0
while IFS= read -r migration; do
  [[ -n "$migration" ]] || continue
  db --single-transaction --file=- < "$root/supabase/migrations/$migration" > "$work/migration.log" 2>&1 ||
    { echo "HISTORY_FAIL $migration"; tail -12 "$work/migration.log";exit 1; }
  count=$((count+1))
done < "$work/migrations"
[[ "$count" -ge 104 ]] || exit 1
echo "Canonical historical migrations: $count"
ROOT="$root" node --input-type=module <<'NODE' > "$work/proposals"
import fs from "node:fs";
import {execFileSync} from "node:child_process";
const root=process.env.ROOT;
const rows=JSON.parse(fs.readFileSync(root+"/scripts/fundacao/sql-candidates.json"));
if(rows.length!==17||rows.filter(x=>x.owner==="felipe").length!==6)throw Error("proposal manifest must contain 17 complete candidates");
const ids=new Set();
for(const x of rows){
 if(!/^docs\/fundacao\/(eva|roberto|adao|felipe)\/[A-Za-z0-9_.-]+\.sql$/.test(x.path)
   ||!x.requires.every(k=>ids.has(k)))throw Error("invalid candidate dependency");
 const sha=execFileSync("git",["-C",root,"hash-object",x.path],{encoding:"utf8"}).trim();
 if(sha!==x.blob)throw Error("candidate blob mismatch "+x.path);
 ids.add(x.id);
 console.log(x.path);
}
NODE
while IFS= read -r proposal; do
  db --single-transaction --file=- < "$root/$proposal" > "$work/install.log" 2>&1 ||
    { echo "INTEGRATED_DDL_FAIL $proposal";tail -12 "$work/install.log";exit 1; }
done < "$work/proposals"
echo "All 17 integrated candidate SQL files compiled in PG17"
db < "$root/scripts/fundacao/pg-fixture.sql"
db < "$root/tests/felipe-sql/integrated-quota-fixture.sql"
shop=20000000-0000-4000-8000-000000000001
actor=10000000-0000-4000-8000-000000000001
# A failed write must roll back its reservation, product, and counter.
cat > "$work/invalid.sql" <<SQL
BEGIN;
SELECT set_config('request.jwt.claim.sub','$actor',true);
SELECT public.save_catalog_product('$shop','96000000-0000-4000-8000-000000000003',
 NULL,'Rejeitar saldo negativo','',3000,ARRAY[]::text[],
 '[{"id":"97000000-0000-4000-8000-000000000003","label":"Padrão","stock":-1}]'::jsonb);
COMMIT;
SQL
if db -At --file=- < "$work/invalid.sql" > "$work/invalid.out" 2>&1;then
 echo 'NEGATIVE_PRODUCT_ACCEPTED';exit 1
fi
grep -q 'Cada variação precisa de identificação e estoque válido' "$work/invalid.out" ||
 { echo 'WRONG_NEGATIVE_FAILURE';tail -10 "$work/invalid.out";exit 1; }
db -Atc "SELECT count(*) FROM public.products WHERE id='96000000-0000-4000-8000-000000000003'" | grep -qx 0
db -Atc "SELECT count(*) FROM commercial_private.usage_reservations" | grep -qx 0
db -Atc "SELECT product_count FROM public.personalized_usage_counters WHERE store_id='$shop'" | grep -qx 1
echo 'Atomic rollback on invalid variation: PASS'
cat > "$work/create-a.sql" <<SQL
BEGIN;
SELECT set_config('request.jwt.claim.sub','$actor',true);
SELECT public.save_catalog_product('$shop','96000000-0000-4000-8000-000000000001',
 NULL,'Produto concorrente A','',3000,ARRAY[]::text[],
 '[{"id":"97000000-0000-4000-8000-000000000001","label":"Padrão","stock":5}]'::jsonb);
SELECT pg_sleep(1);
COMMIT;
SQL
cat > "$work/create-b.sql" <<SQL
BEGIN;
SELECT set_config('request.jwt.claim.sub','$actor',true);
SELECT public.save_catalog_product('$shop','96000000-0000-4000-8000-000000000002',
 NULL,'Produto concorrente B','',3000,ARRAY[]::text[],
 '[{"id":"97000000-0000-4000-8000-000000000002","label":"Padrão","stock":5}]'::jsonb);
COMMIT;
SQL
db -At --file=- < "$work/create-a.sql" > "$work/a.out" 2>&1 & a=$!
sleep .2
db -At --file=- < "$work/create-b.sql" > "$work/b.out" 2>&1 & b=$!
set +e
wait "$a"; a_code=$?
wait "$b"; b_code=$?
set -e
if [[ "$a_code" -ne 0 || "$b_code" -eq 0 ]];then
 echo "QUOTA_RACE_UNEXPECTED_RESULTS A=$a_code B=$b_code"
 tail -25 "$work/a.out"; tail -25 "$work/b.out";exit 1
fi
grep -q 'COMMERCIAL_LIMIT_REACHED' "$work/b.out" ||
  { echo 'QUOTA_RACE_FAILED_WITH_WRONG_REASON';tail -25 "$work/b.out";exit 1; }
db -Atc "SELECT product_count FROM public.personalized_usage_counters WHERE store_id='$shop'" | grep -qx 2
db -Atc "SELECT count(*) FROM commercial_private.usage_reservations WHERE store_id='$shop' AND resource='products' AND state='committed'" | grep -qx 1
db -Atc "SELECT count(*) FROM commercial_private.usage_reservations WHERE store_id='$shop' AND state='reserved'" | grep -qx 0
db -Atc "SELECT stock FROM public.variants WHERE id='97000000-0000-4000-8000-000000000001'" | grep -qx 5
db -Atc "SELECT count(*) FROM public.commerce_stock_effects WHERE event_key='catalog:initial:97000000-0000-4000-8000-000000000001' AND result='applied'" | grep -qx 1
echo 'Last product slot claimed once, stock received once: PASS'
# Retrying an existing product must not reserve/commit or restore its old stock.
cat > "$work/retry.sql" <<SQL
BEGIN;
SELECT set_config('request.jwt.claim.sub','$actor',true);
SELECT public.save_catalog_product('$shop','96000000-0000-4000-8000-000000000001',
 NULL,'Produto editado sem nova reserva','',3000,ARRAY[]::text[],
 '[{"id":"97000000-0000-4000-8000-000000000001","label":"Padrão","stock":900}]'::jsonb);
COMMIT;
SQL
db -At --file=- < "$work/retry.sql" > "$work/retry.out" 2>&1 ||
 { echo 'IDEMPOTENT_UPDATE_FAILED';tail -20 "$work/retry.out";exit 1; }
db -Atc "SELECT count(*) FROM commercial_private.usage_reservations WHERE store_id='$shop'" | grep -qx 1
db -Atc "SELECT stock FROM public.variants WHERE id='97000000-0000-4000-8000-000000000001'" | grep -qx 5
db -Atc "SELECT product_count FROM public.personalized_usage_counters WHERE store_id='$shop'" | grep -qx 2
echo 'Idempotent metadata retry, no double reservation/restock: PASS'
echo 'FELIPE_PG17_INTEGRATED_QUOTA_PASS (synthetic entitlement, NOT finance verification)'
