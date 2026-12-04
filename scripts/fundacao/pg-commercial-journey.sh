#!/usr/bin/env bash
# Disposable PG17 only, invoked after the base fixtures and financial test helpers.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" = true && -z "${DATABASE_URL:-}${PGHOST:-}${SUPABASE_DB_URL:-}" ]] || exit 2
name="${1:?container}"; work="${2:?temp directory}"
[[ "$name" = eva-integrated-pg-* && "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$name")" = none ]] || exit 2
db(){ docker exec -i "$name" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d eva_fixture "$@"; }
db -At -c 'select id from eva_isolated.marker' | grep -qx synthetic-only
shop=94000000-0000-4000-8000-000000000001
actor=94000000-0000-4000-8000-000000000002
account=91000000-0000-4000-8000-000000000001
# Synthetic provider bindings only. Never manually set paid/coverage/active terms.
db <<'SQL'
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES('94000000-0000-4000-8000-000000000002','eva-journey@example.invalid',now());
INSERT INTO public.stores(id,owner_id,slug,onboarding_step,sales_mode)
 VALUES('94000000-0000-4000-8000-000000000001','94000000-0000-4000-8000-000000000002','eva-journey',6,'catalog');
SET ROLE service_role;
SELECT public.reserve_personalized_initial('94000000-0000-4000-8000-000000000001','94000000-0000-4000-8000-000000000002',
 '{"kind":"plan","price_table_version":"eva-synthetic-one-slot","sales_mode":"catalog","max_products":1,"max_photos_per_product":5,"base_cents":1490,"product_cents":0,"photo_cents":0,"rounding_cents":0,"monthly_cents":1490}'::jsonb);
RESET ROLE;
UPDATE public.subscriptions SET provider_id='sub_eva_journey',customer_ref='cus_eva_journey' WHERE store_id='94000000-0000-4000-8000-000000000001' AND kind='plan';
DO $$ BEGIN
 IF public.store_access_allowed('94000000-0000-4000-8000-000000000001') IS NOT FALSE THEN RAISE EXCEPTION 'unpaid store authorized'; END IF;
 IF EXISTS(SELECT 1 FROM commercial_private.coverage WHERE store_id='94000000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'coverage before payment'; END IF;
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000002',false);
DO $$ BEGIN
 BEGIN
  PERFORM public.save_catalog_product_cost('94000000-0000-4000-8000-000000000001','94000000-0000-4000-8000-000000000010',NULL,'Unpaid','',1000,ARRAY[]::text[],
   '[{"id":"94000000-0000-4000-8000-000000000011","label":"Unique","stock":1}]',NULL,NULL,NULL,NULL);
  RAISE EXCEPTION 'unpaid product creation accepted';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%COMMERCIAL_ENTITLEMENT_DENIED%' THEN RAISE; END IF;
 END;
END $$;
RESET ROLE;
SET ROLE service_role;
SELECT public.billing_enqueue_asaas('sandbox','91000000-0000-4000-8000-000000000001','evt_eva_journey','PAYMENT_RECEIVED','pay_eva_journey');
DO $$
DECLARE job jsonb; result text;
BEGIN
 job:=public.billing_claim_job('sandbox','91000000-0000-4000-8000-000000000001','payment');
 IF job IS NULL THEN RAISE EXCEPTION 'journey job missing'; END IF;
 result:=eva_fixture_finance.apply_job(job,eva_fixture_finance.snapshot('pay_eva_journey','RECEIVED',1490)||
   jsonb_build_object('customer','cus_eva_journey','subscription','sub_eva_journey','dueDate',(now() AT TIME ZONE 'America/Sao_Paulo')::date));
 IF result<>'applied' THEN RAISE EXCEPTION 'journey payment result %',result; END IF;
END $$;
RESET ROLE;
DO $$
DECLARE coverage jsonb;
BEGIN
 IF public.store_access_allowed('94000000-0000-4000-8000-000000000001') IS NOT TRUE THEN RAISE EXCEPTION 'paid plan access denied'; END IF;
 coverage:=public.commercial_read_coverage('94000000-0000-4000-8000-000000000001','sandbox','91000000-0000-4000-8000-000000000001');
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coverage) c WHERE c->>'chargeId'='pay_eva_journey' AND c->>'disposition'='retain' AND c->>'evidenceVerified'='true') THEN RAISE EXCEPTION 'no verified retained coverage'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.personalized_contract_state WHERE store_id='94000000-0000-4000-8000-000000000001' AND active_terms_id IS NOT NULL) THEN RAISE EXCEPTION 'paid terms not activated'; END IF;
END $$;
SQL
# Real product entrypoint, one slot. Each psql process uses an independent connection.
save(){
 local product="$1" variant="$2" qty="$3" title="$4"
 printf "SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','%s',false); SELECT public.save_catalog_product_cost('%s','%s',NULL,'%s','',1000,ARRAY[]::text[],'[{\"id\":\"%s\",\"label\":\"Unique\",\"stock\":%s}]'::jsonb,NULL,NULL,NULL,NULL);" "$actor" "$shop" "$product" "$title" "$variant" "$qty"
}
a=94000000-0000-4000-8000-000000000020
av=94000000-0000-4000-8000-000000000021
b=94000000-0000-4000-8000-000000000030
bv=94000000-0000-4000-8000-000000000031
# Invalid stock forces rollback after quota reservation. A later valid creation must still work.
if db -At -c "$(save "$a" "$av" -1 Bad)" > "$work/journey-invalid" 2>&1; then echo 'Invalid stock creation accepted'; exit 1; fi
db -At -c "select count(*) from commercial_private.usage_reservations where store_id='$shop'" | grep -qx 0
db -At -c "select count(*) from public.products where store_id='$shop'" | grep -qx 0
db -At -c "BEGIN; $(save "$a" "$av" 1 First) SELECT pg_sleep(1); COMMIT;" > "$work/journey-a" 2>&1 & first=$!
db -At -c "$(save "$b" "$bv" 1 Second)" > "$work/journey-b" 2>&1 & second=$!
ra=0; rb=0; wait "$first" || ra=$?; wait "$second" || rb=$?
if [[ "$ra" = 0 && "$rb" != 0 ]]; then winner="$a"; sku="$av"; loser="$work/journey-b"
elif [[ "$rb" = 0 && "$ra" != 0 ]]; then winner="$b"; sku="$bv"; loser="$work/journey-a"
else cat "$work/journey-a" "$work/journey-b"; echo 'Last quota race failed'; exit 1; fi
grep -q 'COMMERCIAL_LIMIT_REACHED' "$loser" || { cat "$loser"; exit 1; }
db -At -c "select count(*) from commercial_private.usage_reservations where store_id='$shop' and state='committed'" | grep -qx 1
db -At -c "select product_count from public.personalized_usage_counters where store_id='$shop'" | grep -qx 1
db -At -c "select stock from public.variants where id='$sku'" | grep -qx 1
# Commerce stock debit requires the order's tenant and economic basket.
db -At -c "INSERT INTO public.orders(id,store_id,channel,status,buyer,total_cents,items,request_id)
 VALUES('94000000-0000-4000-8000-000000000099','$shop','online','pending',
 'PG17 commerce buyer',1000,jsonb_build_array(jsonb_build_object('variant','$sku',
 'quantity',1,'price_cents',1000)),'94000000-0000-4000-8000-000000000098')"
db -At -c "SELECT count(*) FROM public.orders WHERE id='94000000-0000-4000-8000-000000000099'
 AND store_id='$shop' AND items @> jsonb_build_array(jsonb_build_object('variant','$sku','quantity',1))" | grep -qx 1
db -At -c "SET ROLE service_role; SELECT public.commerce_apply_stock_operation('$shop','online','eva-journey-sale','sale',jsonb_build_array(jsonb_build_object('variant_id','$sku','quantity',1)),'94000000-0000-4000-8000-000000000099')" | grep -qx applied
db -At -c "SET ROLE service_role; SELECT public.commerce_apply_stock_operation('$shop','online','eva-journey-sale','sale',jsonb_build_array(jsonb_build_object('variant_id','$sku','quantity',1)),'94000000-0000-4000-8000-000000000099')" | grep -qx applied
# Stale edit repeats stock=1; it must NOT replenish the already sold unit.
db -At -c "$(save "$winner" "$sku" 1 Renamed)"
db -At -c "select stock from public.variants where id='$sku'" | grep -qx 0
db -At -c "select count(*) from commercial_private.usage_reservations where store_id='$shop' and state='committed'" | grep -qx 1
db -At -c "select count(*) from public.stock_adjustments where origin_event_key='eva-journey-sale'" | grep -qx 1
echo 'PG17 journey PASS: synthetic contract reservation, verified payment, coverage/terms, unpaid denial, atomic rollback, last quota race, stock, sale and stale edit'
