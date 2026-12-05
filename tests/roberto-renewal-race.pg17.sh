#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" = true && -z "${DATABASE_URL:-}${PGHOST:-}${PGSERVICE:-}${SUPABASE_DB_URL:-}" ]] || exit 2
name="${1:?}"; work="${2:?}"
[[ "$name" =~ ^(roberto-canonical|eva-reconstruction-pg)-[0-9]+-[0-9]+$ ]] || exit 2
[[ "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$name")" = none ]] || exit 2
db(){ docker exec -i "$name" psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d eva_fixture "$@"; }
[[ "$(db -c 'select id from eva_isolated.marker')" = synthetic-only ]] || exit 2
db < tests/roberto-renewal-race-setup.pg17.sql
accept(){
 local id="$1"
 local cmd
 cmd="$(db -c "SELECT format('SELECT public.commercial_accept_bundle(%L::uuid,%L::uuid,%L,%L,%L::uuid,%L::uuid,%L);',shop,actor,'sandbox',account::text,quote_id,op,hash) FROM eva_isolated.roberto_race WHERE id=$id")"
 db -c "BEGIN; SET ROLE service_role; $cmd SELECT pg_sleep(0.3); COMMIT;"
}
set +e
accept 1 >"$work/race1.log" 2>&1 & p1=$!
accept 2 >"$work/race2.log" 2>&1 & p2=$!
wait "$p1"; rc1=$?
wait "$p2"; rc2=$?
set -e
if [[ "$rc1" = 0 && "$rc2" != 0 ]]; then grep -q COMMERCIAL_STALE_CONTRACT_REVISION "$work/race2.log"
elif [[ "$rc2" = 0 && "$rc1" != 0 ]]; then grep -q COMMERCIAL_STALE_CONTRACT_REVISION "$work/race1.log"
else cat "$work/race1.log" "$work/race2.log"; exit 1; fi
db < tests/roberto-renewal-race-verify.pg17.sql
# Competing leases must not run two provider updates for one shop.
claim(){ db -c "BEGIN; SET ROLE service_role; SELECT coalesce(public.billing_claim_job('sandbox','91000000-0000-4000-8000-000000000001','recurrence')::text,'null'); SELECT pg_sleep(0.3); COMMIT;"; }
claim >"$work/claim1.log" & p1=$!
claim >"$work/claim2.log" & p2=$!
wait "$p1"; wait "$p2"
if [[ "$(grep -h -c '^{' "$work/claim1.log" "$work/claim2.log" | awk '{s+=$1} END{print s}')" != 1 ]]; then cat "$work/claim1.log" "$work/claim2.log"; exit 1; fi
echo 'PASS two independent PG17 sessions: one stale quote rejected and one lease for same subscription'
