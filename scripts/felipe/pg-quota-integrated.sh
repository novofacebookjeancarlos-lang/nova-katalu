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
if(rows.length!==18||rows.filter(x=>x.owner==="felipe").length!==6||rows.filter(x=>x.owner==="adao").length!==4)throw Error("proposal manifest must contain 18 complete owner-verified candidates");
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
echo "All 18 integrated candidate SQL files compiled in PG17"
# Verify direct API permissions: the alternative Adão entry must not reserve twice.
db < "$root/tests/felipe-sql/canonical-admission.sql"
echo 'Canonical merchant writer and closed commercial API permissions: PASS'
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


# THREE-WRITER RACE on a real candidate: checkout SALE holds the shop,
# while Bling ERP attempts an old snapshot and AI attempts a stale adjustment.
# Both see the post-sale stock only after the same deterministic store lock.
db -Atc "UPDATE public.addon_catalog SET feature_enabled=true WHERE kind='erp_export'"
db -Atc "INSERT INTO public.store_addon_pilots(store_id,kind,expires_at,granted_by,reason)
 VALUES('$shop','erp_export',now()+interval '1 day',
 '10000000-0000-4000-8000-000000000003','Synthetic ERP gate only')"
db -Atc "INSERT INTO public.bling_connections(store_id,generation,state)
 VALUES('$shop','99000000-0000-4000-8000-000000000001','connected')"
db -Atc "INSERT INTO public.bling_sync_settings(store_id,generation,enabled,enabled_at)
 VALUES('$shop','99000000-0000-4000-8000-000000000001',true,now()-interval '1 day')"
db -Atc "INSERT INTO public.bling_product_links(store_id,generation,external_id,product_id,variant_id)
 VALUES('$shop','99000000-0000-4000-8000-000000000001','12345',
 '96000000-0000-4000-8000-000000000001','97000000-0000-4000-8000-000000000001')"
db -Atc "SELECT public.bling_access('$shop','$actor')" | grep -qx t
db -Atc "UPDATE public.ai_config SET enabled=true,pilot_only=false WHERE singleton"
db -Atc "INSERT INTO public.ai_turns(id,store_id,actor_id,conversation_id,mode,purpose,prompt,state,proposal)
 VALUES('98000000-0000-4000-8000-000000000001','$shop','$actor',
 '98000000-0000-4000-8000-000000000003','assistant','product',
 'Movimentar estoque de teste','complete',
 '{\"action\":\"adjust_stock\",\"target_id\":\"97000000-0000-4000-8000-000000000001\",\"expected\":{\"stock\":5},\"stock_delta\":2,\"reason\":\"teste de reposicao\"}')"
db -Atc "INSERT INTO public.orders(id,store_id,channel,status,buyer,total_cents,items,request_id)
 VALUES('a2000000-0000-4000-8000-000000000001','$shop','online','pending',
 'Synthetic buyer',3000,
 '[{\"variant\":\"97000000-0000-4000-8000-000000000001\",\"quantity\":1}]'::jsonb,
 'b2000000-0000-4000-8000-000000000001')"
cat > "$work/sale-erp-ai.sql" <<SQL
BEGIN;
SELECT public.commerce_apply_stock_operation('$shop','online','felipe:three-way-sale','sale',
 '[{"variant_id":"97000000-0000-4000-8000-000000000001","quantity":1}]'::jsonb,
 'a2000000-0000-4000-8000-000000000001');
SELECT pg_sleep(1);
COMMIT;
SQL
cat > "$work/erp.sql" <<SQL
SET lock_timeout='8s';
SELECT public.bling_apply_product_snapshot('$shop','99000000-0000-4000-8000-000000000001',
 '12345','ERP atrasado',3000,true,8,5,clock_timestamp()-interval '1 hour');
SQL
cat > "$work/ai-stale.sql" <<SQL
BEGIN;
SET LOCAL lock_timeout='8s';
SELECT set_config('request.jwt.claim.sub','$actor',true);
SELECT public.ai_apply_creation('$shop','$actor','98000000-0000-4000-8000-000000000001');
COMMIT;
SQL
db -At --file=- < "$work/sale-erp-ai.sql" > "$work/sale3" 2>&1 & checkout=$!
sleep .15
db -At --file=- < "$work/erp.sql" > "$work/erp3" 2>&1 & erp=$!
db -At --file=- < "$work/ai-stale.sql" > "$work/ai3" 2>&1 & ai=$!
set +e
wait "$checkout"; checkout_code=$?
wait "$erp"; erp_code=$?
wait "$ai"; ai_code=$?
set -e
if [[ "$checkout_code" -ne 0 || "$erp_code" -ne 0 || "$ai_code" -eq 0 ]];then
 echo "THREE_WAY_RACE_UNEXPECTED checkout=$checkout_code erp=$erp_code ai=$ai_code"
 tail -20 "$work/sale3";tail -20 "$work/erp3";tail -20 "$work/ai3";exit 1
fi
grep -qx applied "$work/sale3" || { echo 'CHECKOUT_SALE_NOT_APPLIED';exit 1; }
grep -qx t "$work/erp3" || { echo 'ERP_SNAPSHOT_NOT_CHECKED';tail -15 "$work/erp3";exit 1; }
grep -q AI_STALE "$work/ai3" || { echo 'AI_STALE_SNAPSHOT_ACCEPTED';tail -15 "$work/ai3";exit 1; }
db -Atc "SELECT stock FROM public.variants WHERE id='97000000-0000-4000-8000-000000000001'" | grep -qx 4
db -Atc "SELECT applied_at IS NULL FROM public.ai_turns WHERE id='98000000-0000-4000-8000-000000000001'" | grep -qx t
db -Atc "SELECT count(*) FROM public.commerce_stock_effects WHERE event_key LIKE 'bling:%' AND store_id='$shop'" | grep -qx 0
echo 'Real PG17 concurrent checkout + stale Bling + stale AI: PASS'
# Fresh AI snapshot is the only route to a subsequent stock correction.
db -Atc "INSERT INTO public.ai_turns(id,store_id,actor_id,conversation_id,mode,purpose,prompt,state,proposal)
 VALUES('98000000-0000-4000-8000-000000000002','$shop','$actor',
 '98000000-0000-4000-8000-000000000003','assistant','product',
 'Reposicao conferida','complete',
 '{\"action\":\"adjust_stock\",\"target_id\":\"97000000-0000-4000-8000-000000000001\",\"expected\":{\"stock\":4},\"stock_delta\":2,\"reason\":\"entrada real\"}')"
cat > "$work/ai-retry.sql" <<SQL
BEGIN;
SELECT set_config('request.jwt.claim.sub','$actor',true);
SELECT public.ai_apply_creation('$shop','$actor','98000000-0000-4000-8000-000000000002');
COMMIT;
SQL
db -At --file=- < "$work/ai-retry.sql" > "$work/ai-success" 2>&1 ||
 { echo 'AI_FRESH_WRITE_FAILED';tail -20 "$work/ai-success";exit 1; }
db -At --file=- < "$work/ai-retry.sql" > "$work/ai-replay" 2>&1 ||
 { echo 'AI_REPLAY_FAILED';tail -20 "$work/ai-replay";exit 1; }
db -Atc "SELECT stock FROM public.variants WHERE id='97000000-0000-4000-8000-000000000001'" | grep -qx 6
db -Atc "SELECT count(*) FROM public.commerce_stock_effects WHERE event_key='ai:adjust:98000000-0000-4000-8000-000000000002'" | grep -qx 1
echo 'Fresh AI adjustment and idempotent replay: PASS'
