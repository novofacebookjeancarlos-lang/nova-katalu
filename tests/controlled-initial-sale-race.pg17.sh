#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && -z "${DATABASE_URL:-}${PGHOST:-}${PGSERVICE:-}${SUPABASE_DB_URL:-}${PGPASSWORD:-}" ]] || exit 2
name="${1:?isolated container}"
proof="${2:?proof directory}"
[[ "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$name")" == none ]]
db() { docker exec -i "$name" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$@"; }
db eva_fixture -Atqc 'select id from eva_isolated.marker' | grep -qx synthetic-only
db eva_fixture -Atqc "select current_setting('server_version_num')::int between 170000 and 179999" | grep -qx t
database=controlled_initial_sale_race
db postgres -c "CREATE DATABASE $database TEMPLATE eva_fixture"
trap 'db postgres -c "DROP DATABASE $database WITH (FORCE)"' EXIT

op=89000000-0000-4000-8000-000000000006
account=89000000-0000-4000-8000-000000000001
actor=89000000-0000-4000-8000-000000000003
shop="$(db "$database" -Atq <<SQL
UPDATE public.platform_billing_environment SET environment='production' WHERE singleton;
INSERT INTO billing_private.accounts(environment,account_id,wallet_id)
  VALUES ('production','$account','89000000-0000-4000-8000-000000000002')
  ON CONFLICT(environment) DO UPDATE SET account_id=excluded.account_id,wallet_id=excluded.wallet_id;
INSERT INTO auth.users(id,email,email_confirmed_at)
  VALUES('$actor','controlled-race@example.invalid',now());
SELECT public.commercial_ensure_minimal_store('$actor','controlled-race-fixture');
SQL
)"
[[ "$shop" =~ ^[0-9a-f-]{36}$ ]]
db "$database" <<SQL
DO \$\$
DECLARE q jsonb; catalog_offer uuid;
BEGIN
  PERFORM billing_private.enable_initial_sale(
    '89000000-0000-4000-8000-000000000005','$shop','$actor','$account',
    'plan.catalog.base',1490,'concurrency approval fixture');
  SELECT current_offer_id INTO STRICT catalog_offer FROM commercial_private.offer_availability WHERE service_code='plan.catalog.base';
  q:=public.commercial_quote_bundle('$shop','$actor','production','$account',
    jsonb_build_array(jsonb_build_object('offerId',catalog_offer,'quantity',1)));
  PERFORM public.commercial_accept_bundle('$shop','$actor','production','$account',(q->>'quoteId')::uuid,'$op',q->>'quoteHash');
  PERFORM public.billing_bundle_target('$shop','$actor','production','$account','$op',true);
END \$\$;
SQL
claim="SELECT public.billing_claim_initial_bundle('$shop','$actor','production','$account','$op','customer')"
# Keep the winning transaction open after its claim until the loser is waiting
# on the transaction lock. The output files independently prove both results.
application_name=controlled_initial_sale_claim_a
db "$database" -Atq -c "SET application_name='$application_name'" -c 'BEGIN' -c "$claim" \
  -c 'SELECT pg_sleep(2)' -c 'COMMIT' > "$proof/controlled-claim-a" &
first_pid=$!
ready=false
for attempt in {1..20}; do
  if db "$database" -Atqc "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name='$application_name' AND wait_event='PgSleep')" | grep -qx t; then
    ready=true
    break
  fi
  sleep 0.1
done
second_status=0
if [[ "$ready" == true ]]; then
  db "$database" -Atqc "$claim" > "$proof/controlled-claim-b" || second_status=$?
fi
wait "$first_pid"
[[ "$ready" == true && "$second_status" == 0 ]]
grep -qx t "$proof/controlled-claim-a"
grep -qx f "$proof/controlled-claim-b"
db "$database" -Atqc "SELECT count(*) FROM public.subscriptions WHERE store_id='$shop' AND customer_creating_since IS NOT NULL" | grep -qx 1
echo 'PASS concurrent initial sale provider claim'
