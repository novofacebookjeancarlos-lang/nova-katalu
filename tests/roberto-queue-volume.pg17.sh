#!/usr/bin/env bash
# Actual PostgreSQL queue/RPCs with synthetic provider GETs. Never run on a hosted DB.
set -euo pipefail
[[ "$(printenv GITHUB_ACTIONS)" = true && -z "$(printenv DATABASE_URL PGHOST SUPABASE_DB_URL || true)" ]] || exit 2
name="$1"; work="$2"
[[ "$name" = eva-integrated-pg-* && -d "$work" ]] || exit 2
test "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$name")" = none
test "$(docker exec "$name" psql -XqAt -U postgres -d eva_fixture -c 'select id from eva_isolated.marker')" = synthetic-only
docker exec "$name" createdb -U postgres -T eva_fixture roberto_volume
db(){ docker exec -i "$name" psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d roberto_volume "$@"; }
test "$(db -c "select current_setting('server_version_num')::int between 170000 and 179999")" = t
db <<'SQL'
do $$
declare a constant uuid:='91000000-0000-4000-8000-000000000001';
 offer constant uuid:='97000000-0000-4000-8000-000000000001';
 today date:=(clock_timestamp() at time zone 'America/Sao_Paulo')::date;
 actor uuid; shop uuid; q uuid; op uuid; plan uuid;
begin
 if (select environment from public.platform_billing_environment where singleton) is distinct from 'sandbox'
 or (select id from eva_isolated.marker) is distinct from 'synthetic-only'
 or public.billing_commercial_release_marker() is distinct from 'roberto-adao-atomic-v3'
 then raise exception 'isolated integrated sandbox required';end if;
 if exists(select 1 from billing_private.jobs where environment='sandbox' and account_id=a and kind='payment' and state in ('queued','processing'))
 then raise exception 'unrelated payment backlog: volume test cannot measure isolated sample';end if;
 insert into commercial_private.offers(id,service_code,price_version,label,cycle,unit_cents,min_quantity,max_quantity,limits,sellable,feature_enabled)
 values(offer,'plan','roberto-volume-v1','Volume fixture','MONTHLY',1490,1,1,'{}',true,true);
 insert into commercial_private.offer_availability(service_code,current_offer_id,sales_enabled,feature_enabled)
 values('plan',offer,true,true)
 on conflict(service_code) do update set current_offer_id=excluded.current_offer_id,sales_enabled=true,feature_enabled=true;
 for i in 1..64 loop
   actor:=gen_random_uuid();shop:=gen_random_uuid();op:=gen_random_uuid();
   insert into auth.users(id,email,email_confirmed_at) values(actor,'roberto-volume-'||i||'@example.invalid',now());
   insert into public.stores(id,owner_id,slug,onboarding_step) values(shop,actor,'roberto-volume-'||i,6);
   q:=(public.commercial_create_quote(shop,actor,'sandbox',a::text,offer,1,today+1)->>'quoteId')::uuid;
   perform public.commercial_accept_quote(shop,actor,'sandbox',a::text,q,op,'roberto-volume-v1',1490,clock_timestamp());
   plan:=(public.billing_quote_target(shop,actor,'sandbox',a,op,true)->'contract'->>'id')::uuid;
   if plan is null then raise exception 'volume contract missing';end if;
   -- Synthetic binding only. Never directly grant coverage or insert financial evidence.
   update public.subscriptions set provider_id='sub_roberto_volume_'||i,customer_ref='cus_roberto_volume_'||i where id=plan;
 end loop;
end $$;
SQL
# Two different deliveries per resource and one repeated delivery of each event.
db <<'SQL'
set role service_role;
select public.billing_enqueue_asaas('sandbox','91000000-0000-4000-8000-000000000001',
 'evt_roberto_volume_'||i||'_'||j,'PAYMENT_RECEIVED','pay_roberto_volume_'||i)
from generate_series(1,64) i cross join generate_series(1,2) j cross join generate_series(1,2) delivery;
SQL
# Recover one expired lease; the old owner cannot write economic effects.
lease="$(db -c "set role service_role; select public.billing_claim_job('sandbox','91000000-0000-4000-8000-000000000001','payment')")"
[[ "$lease" = \{*\} ]]
db -v job="$lease" <<'SQL'
update billing_private.jobs set lease_until=clock_timestamp()-interval '1 second' where id=(:'job'::jsonb->>'id')::bigint;
SQL
test "$(db -v job="$lease" <<'SQL'
set role service_role;
select public.billing_apply_fenced_payment('sandbox','91000000-0000-4000-8000-000000000001',
 (:'job'::jsonb->>'id')::bigint,(:'job'::jsonb->>'leaseId')::uuid,'{}'::jsonb);
SQL
)" = lease_lost
# Claim and apply in separate autocommit statements across four independent sessions.
worker_sql="$work/roberto-volume-worker.sql"
echo 'set role service_role;' > "$worker_sql"
for i in $(seq 1 80); do
 cat >> "$worker_sql" <<'SQL'
select coalesce(public.billing_claim_job('sandbox','91000000-0000-4000-8000-000000000001','payment'),'{}'::jsonb) as job \gset
select (:'job'::jsonb ? 'id') as claimed \gset
\if :claimed
select pg_sleep(0.05);
select public.billing_apply_fenced_payment('sandbox','91000000-0000-4000-8000-000000000001',
 (:'job'::jsonb->>'id')::bigint,(:'job'::jsonb->>'leaseId')::uuid,
 jsonb_build_object('paymentId',:'job'::jsonb->>'paymentId','subscription','sub_roberto_volume_'||n,
 'customer','cus_roberto_volume_'||n,'currency','BRL','method','PIX','amountCents',1490,'originalAmountCents',1490,
 'dueDate',(clock_timestamp() at time zone 'America/Sao_Paulo')::date,'observedAt',clock_timestamp(),
 'status',case n%4 when 0 then 'RECEIVED' when 1 then 'CONFIRMED' when 2 then 'PENDING' else 'OVERDUE' end,
 'refundDoneCents',null,'refundItems','[]'::jsonb))
from (select split_part(:'job'::jsonb->>'paymentId','_',4)::int n) fixture;
\else
select pg_sleep(0.05);
\endif
SQL
done
pids=()
for i in $(seq 1 4); do
 db < "$worker_sql" > "$work/roberto-volume-$i.log" 2>&1 & pids+=("$!")
done
rc=0
for pid in "${pids[@]}"; do wait "$pid" || rc=1; done
if [[ "$rc" != 0 ]]; then cat "$work"/roberto-volume-*.log; exit 1; fi
test "$(grep -hxc applied "$work"/roberto-volume-*.log | awk '{s+=$1} END{print s}')" = 128
db <<'SQL'
select jsonb_build_object('sample','synthetic PG17, four independent connections, GET latency 50ms',
 'jobs',count(*),'done',count(*) filter(where state='done'),'backlog',count(*) filter(where state in ('queued','processing')),
 'attempts',sum(attempts),'p95Seconds',percentile_cont(0.95) within group(order by extract(epoch from finished_at-received_at)),
 'p99Seconds',percentile_cont(0.99) within group(order by extract(epoch from finished_at-received_at)),
 'maxSeconds',max(extract(epoch from finished_at-received_at)),
 'jobsPerSecond',count(*)/greatest(0.001,extract(epoch from max(finished_at)-min(received_at))))
from billing_private.jobs where kind='payment' and payment_id like 'pay_roberto_volume_%';
do $$
begin
 if (select count(*) from billing_private.jobs where kind='payment' and payment_id like 'pay_roberto_volume_%')<>128
 or (select count(*) from billing_private.jobs where kind='payment' and payment_id like 'pay_roberto_volume_%' and state='done')<>128
 or (select sum(attempts) from billing_private.jobs where kind='payment' and payment_id like 'pay_roberto_volume_%')<>129
 or (select count(*) from billing_private.observations where payment_id like 'pay_roberto_volume_%')<>128
 or (select count(*) from public.billing_charges where provider_payment_id like 'pay_roberto_volume_%')<>64
 or (select count(*) from commercial_private.coverage where charge_id like 'pay_roberto_volume_%')<>32
 or exists(select 1 from billing_private.jobs where kind='payment' and payment_id like 'pay_roberto_volume_%' and finished_at-received_at>interval '60 seconds')
 then raise exception 'volume integrity or synthetic 60s objective failed';end if;
end $$;
SQL
echo 'ROBERTO PG17 VOLUME PASS — synthetic DB only; not provider or production capacity'
