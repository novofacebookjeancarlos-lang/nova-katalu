#!/usr/bin/env bash
# Disposable network-none PostgreSQL clone. Never point at hosted infrastructure.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" = true && -z "${DATABASE_URL:-}${PGHOST:-}${PGSERVICE:-}${SUPABASE_DB_URL:-}${PGPASSWORD:-}" ]] || exit 2
name="$1"
proof="$2"
[[ "$name" =~ ^eva-reconstruction-pg-[0-9]+-[0-9]+$ ]]
[[ "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$name")" = none ]]
pg(){ local database="$1"; shift; docker exec -i "$name" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$database" "$@"; }
[[ "$(pg eva_fixture -Atqc 'select id from eva_isolated.marker')" = synthetic-only ]]
pg postgres -c 'CREATE DATABASE mission01_concurrency_template TEMPLATE eva_fixture'
pg mission01_concurrency_template < docs/performance/mission01-concurrent-fixture.pg17.sql
IFS='|' read -r shop actor product key < <(pg mission01_concurrency_template -At -F '|' -c 'SELECT shop,actor,product,key FROM mission01_fixture.params')
[[ "$shop" =~ ^[a-f0-9-]{36}$ && "$actor" =~ ^[a-f0-9-]{36}$ && "$product" =~ ^[a-f0-9-]{36}$ ]]
[[ "$key" =~ ^vitrina-media/[a-f0-9-]{36}/product/[a-f0-9-]{36}[.]webp$ ]]
read_samples(){
 local db="$1" rpc="$2" label="$3"
 pg "$db" -v shop="$shop" -v key="$key" -v rpc="$rpc" -v label="$label" <<'SQL'
CREATE TEMP TABLE samples(ms numeric,allowed boolean);
GRANT INSERT,SELECT ON samples TO service_role;
SELECT set_config('mission01.shop',:'shop',false),set_config('mission01.key',:'key',false),
 set_config('mission01.rpc',:'rpc',false),set_config('mission01.label',:'label',false);
SET ROLE service_role;
DO $sample$
DECLARE i int; t timestamptz; ok boolean;
BEGIN
 FOR i IN 1..20 LOOP
  t:=clock_timestamp();
  IF current_setting('mission01.rpc')='before' THEN ok:=public.public_media_reference_allowed(current_setting('mission01.shop')::uuid,current_setting('mission01.key'));
  ELSE ok:=public.public_media_reference_allowed_indexed(current_setting('mission01.shop')::uuid,current_setting('mission01.key'));END IF;
  INSERT INTO samples VALUES(extract(epoch FROM clock_timestamp()-t)*1000,ok);
 END LOOP;
END $sample$;
RESET ROLE;
SELECT 'CONCURRENT_READ' marker,current_setting('mission01.label') scenario,count(*) samples,
 round(avg(ms),3) mean_ms,round(percentile_cont(.95) WITHIN GROUP(ORDER BY ms)::numeric,3) p95_ms,bool_and(allowed) authorized
 FROM samples;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM samples WHERE NOT allowed) THEN RAISE EXCEPTION 'unexpected reader denial';END IF;END $$;
SQL
}
for mode in baseline gin_on gin_off; do
 database="mission01_concurrency_$mode"
 pg postgres -c "CREATE DATABASE $database TEMPLATE mission01_concurrency_template"
 rpc=after
 if [[ "$mode" = baseline ]]; then
  pg "$database" -c 'DROP INDEX public.media_lookup_product_gallery_idx,public.media_lookup_variant_key_idx,public.media_lookup_category_key_idx,public.media_lookup_visible_category_idx'
  rpc=before
 elif [[ "$mode" = gin_on ]]; then
  pg "$database" -c 'ALTER INDEX public.media_lookup_product_gallery_idx SET (fastupdate=on)'
 fi
 read_samples "$database" "$rpc" "$mode-idle"
 # Real authenticated 100-product import; hold the top-level transaction so
 # independent readers can inspect MVCC and relation/advisory locks.
 pg "$database" -v shop="$shop" -v actor="$actor" > "$proof/mission01-concurrent-$mode-writer.log" 2>&1 <<'SQL' &
BEGIN;
SELECT set_config('request.jwt.claim.sub',:'actor',true),set_config('request.jwt.claim.role','authenticated',true);
SET LOCAL ROLE authenticated;
\echo WRITER_STARTED
SELECT public.commercial_import_catalog_atomic(:'shop'::uuid,repeat('e',64),ARRAY['Fixture'],
 (SELECT jsonb_agg(jsonb_build_object('name','Concurrent product '||i,'category','Fixture','description','Synthetic',
  'price_cents',1000,'photos',jsonb_build_array('https://img.kataluu.com.br/vitrina-media/'||:'shop'||'/product/'||md5('concurrent-photo'||i)::uuid||'.webp'),
  'variants',jsonb_build_array(jsonb_build_object('label','Padrão','stock',0,'sku','CONCURRENT-'||i)),'visible',true))
 FROM generate_series(1,100) i),'[]'::jsonb);
\echo WRITER_HOLD
SELECT pg_sleep(3);
COMMIT;
\echo WRITER_DONE
SQL
 writer_pid=$!
 for i in $(seq 1 100); do
  grep -q WRITER_STARTED "$proof/mission01-concurrent-$mode-writer.log" && break
  kill -0 "$writer_pid" 2>/dev/null || { wait "$writer_pid"; exit 1; }
  sleep .05
 done
 grep -q WRITER_STARTED "$proof/mission01-concurrent-$mode-writer.log"
 read_samples "$database" "$rpc" "$mode-writer-open"
 pg "$database" -c "SELECT 'CONCURRENT_LOCKS' marker,locktype,mode,granted,count(*) FROM pg_locks l JOIN pg_stat_activity a USING(pid) WHERE a.datname=current_database() AND a.pid<>pg_backend_pid() GROUP BY locktype,mode,granted ORDER BY locktype,mode"
 wait "$writer_pid"
 [[ "$(pg "$database" -Atqc "SELECT count(*) FROM public.products WHERE store_id='$shop'")" = 101 ]]
 # Archive previously authorized image in an open writer transaction and
 # confirm snapshot behavior before and after commit (no cached approval).
 pg "$database" -v shop="$shop" -v actor="$actor" -v product="$product" > "$proof/mission01-concurrent-$mode-archive.log" 2>&1 <<'SQL' &
BEGIN;
SELECT set_config('request.jwt.claim.sub',:'actor',true),set_config('request.jwt.claim.role','authenticated',true);
SET LOCAL ROLE authenticated;
SELECT public.merchant_archive_product(:'shop'::uuid,:'product'::uuid,true);
\echo ARCHIVE_HOLD
SELECT pg_sleep(3);
COMMIT;
SQL
 archive_pid=$!
 for i in $(seq 1 100); do
  grep -q ARCHIVE_HOLD "$proof/mission01-concurrent-$mode-archive.log" && break
  kill -0 "$archive_pid" 2>/dev/null || { wait "$archive_pid"; exit 1; }
  sleep .05
 done
 grep -q ARCHIVE_HOLD "$proof/mission01-concurrent-$mode-archive.log"
 read_samples "$database" "$rpc" "$mode-before-archive-commit"
 wait "$archive_pid"
 if [[ "$rpc" = before ]]; then fn=public_media_reference_allowed;else fn=public_media_reference_allowed_indexed;fi
 [[ "$(pg "$database" -Atqc "SET ROLE service_role; SELECT public.$fn('$shop','$key')")" = f ]]
 echo "CONCURRENT_ARCHIVE $mode allowed-before-commit denied-after-commit PASS"
 pg postgres -c "DROP DATABASE $database"
done
pg postgres -c 'DROP DATABASE mission01_concurrency_template'
