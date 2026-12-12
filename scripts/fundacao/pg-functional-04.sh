#!/usr/bin/env bash
# Sourced only by pg-integrated.sh after local marker and full proposal installation.
# Every db invocation is an independent psql connection.
set -uo pipefail
fail=0
run_case(){ local label="$1"; shift; if "$@"; then echo "FUNCTIONAL PASS $label"; else echo "FUNCTIONAL FAIL $label"; fail=1; fi; }
account=91000000-0000-4000-8000-000000000001
merchant=91000000-0000-4000-8000-000000000004
actor=91000000-0000-4000-8000-000000000003
finance_setup(){ db < scripts/fundacao/pg-finance-fixture-04.sql; }
finance_denial(){ db < scripts/fundacao/pg-finance-denial-04.sql; }
finance_race(){
 local q="SET ROLE service_role; SELECT public.billing_enqueue_asaas('sandbox','$account','evt_eva_race','PAYMENT_RECEIVED','pay_eva_race')"
 db -At -c "BEGIN; $q; SELECT pg_sleep(1); COMMIT;" > "$work/finance.a" & local a=$!
 db -At -c "$q" > "$work/finance.b" & local b=$!
 wait "$a" && wait "$b" || return 1
 [[ "$(grep -hcx t "$work/finance.a" "$work/finance.b" | awk '{s+=$1} END{print s}')" = 2 ]] || return 1
 db < scripts/fundacao/pg-finance-fencing-04.sql || return 1
 local lease
 lease="$(db -At -c "SET ROLE service_role; SELECT public.billing_claim_job('sandbox','$account','payment')")" || return 1
 [[ "$lease" = \{*\} ]] || return 1
 db -c "UPDATE billing_private.jobs SET lease_until=clock_timestamp()-interval '1 second' WHERE job_key='evt_eva_race'" || return 1
 { printf "SELECT set_config('eva.old_lease','%s',false);\n" "$lease"; cat scripts/fundacao/pg-finance-effects-04.sql; } | db -v VERBOSITY=verbose
}
adao_quote(){
 db < scripts/fundacao/pg-quote-fixture-04.sql || return 1
 local quote
 quote="$(db -At -c "SET ROLE service_role; SELECT public.commercial_create_quote('$merchant','$actor','sandbox','$account','92000000-0000-4000-8000-000000000001',1,(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date+1)->>'quoteId'")" || return 1
 [[ "$quote" =~ ^[0-9a-f-]{36}$ ]] || return 1
 local common="SET ROLE service_role; SELECT public.commercial_accept_quote('$merchant','$actor','sandbox','$account','$quote',"
 local a_sql="$common'92000000-0000-4000-8000-000000000003','eva-v1',499,clock_timestamp());"
 local b_sql="$common'92000000-0000-4000-8000-000000000004','eva-v1',499,clock_timestamp());"
 db -At -v VERBOSITY=verbose -c "BEGIN; $a_sql SELECT pg_sleep(1); COMMIT;" > "$work/quote.a" 2>&1 & local a=$!
 db -At -v VERBOSITY=verbose -c "$b_sql" > "$work/quote.b" 2>&1 & local b=$!
 local rc=0; wait "$a" || rc=1; wait "$b" || rc=1
 cat "$work/quote.a" "$work/quote.b"
 [[ "$rc" = 0 ]] || return 1
 [[ "$(db -At -c "SELECT count(*) FROM commercial_private.operations WHERE quote_id='$quote'")" = 1 ]] || return 1
 grep -q '"reused": true' "$work/quote.a" "$work/quote.b"
}
felipe_stock(){
 db < scripts/fundacao/pg-stock-fixture-04.sql || return 1
 local lines='[{"variant_id":"40000000-0000-4000-8000-000000000001","quantity":1}]'
 local common="SET ROLE service_role; SELECT public.commerce_apply_stock_operation('20000000-0000-4000-8000-000000000001',"
 local a_sql="$common'whatsapp','eva-stock-001','sale','$lines','93000000-0000-4000-8000-000000000001');"
 local b_sql="$common'online','eva-stock-002','sale','$lines','93000000-0000-4000-8000-000000000002');"
 db -At -v VERBOSITY=verbose -c "BEGIN; $a_sql SELECT pg_sleep(1); COMMIT;" > "$work/stock.a" 2>&1 & local a=$!
 db -At -v VERBOSITY=verbose -c "$b_sql" > "$work/stock.b" 2>&1 & local b=$!
 local rc=0; wait "$a" || rc=1; wait "$b" || rc=1; cat "$work/stock.a" "$work/stock.b"
 [[ "$rc" = 0 ]] || return 1
 [[ "$(cat "$work/stock.a" "$work/stock.b" | grep -cx applied)" = 1 ]] || return 1
 [[ "$(cat "$work/stock.a" "$work/stock.b" | grep -cx insufficient)" = 1 ]] || return 1
 db -At -c "$a_sql" > "$work/repeat.a" || return 1
 db -At -c "$b_sql" > "$work/repeat.b" || return 1
 [[ "$(cat "$work/repeat.a" "$work/repeat.b" | grep -cx applied)" = 1 ]] || return 1
 [[ "$(db -At -c "SELECT stock FROM public.variants WHERE id='40000000-0000-4000-8000-000000000001'")" = 0 ]] || return 1
 [[ "$(db -At -c "SELECT count(*) FROM public.stock_adjustments WHERE origin_event_key IN ('eva-stock-001','eva-stock-002')")" = 1 ]]
}
run_case 'Roberto setup' finance_setup
run_case 'Roberto SQLSTATE and no replay mutation' finance_denial
run_case 'Roberto duplicate, independent connections, expired lease, fencing, payment, dispute, refund and AI' finance_race
run_case 'Roberto authoritative projection and rights provenance' db -f - < tests/roberto-commercial-integration.pg17.sql
run_case 'Adao concurrent accept same quote' adao_quote
run_case 'Felipe last unit, two channels, idempotent retry' felipe_stock
# Not an end-to-end purchase: do not call the test full commercial homologation.
echo 'PENDING joint commercial activation, usage/renewal/cancel and payment/return/expiry flows not covered by this harness'
return "$fail"
