#!/usr/bin/env bash
# Targeted P05 follow-up: identical physical clones, committed 100-product
# requests, real 1000/6 caps. Never run against a hosted database.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" = true && -z "${DATABASE_URL:-}${PGHOST:-}${PGSERVICE:-}${SUPABASE_DB_URL:-}${PGPASSWORD:-}" ]] || exit 2
name="$1"; proof="$2"
[[ "$name" =~ ^eva-reconstruction-pg-[0-9]+-[0-9]+$ ]]
[[ "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$name")" = none ]]
pg(){ local database="$1";shift;docker exec -i "$name" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$database" "$@"; }
[[ "$(pg eva_fixture -Atqc 'select id from eva_isolated.marker')" = synthetic-only ]]
pg postgres -c 'CREATE DATABASE mission01_fresh_template TEMPLATE eva_fixture'
pg mission01_fresh_template < docs/performance/mission01-fresh-fixture.pg17.sql
# Clone the same committed fixture before running a single measured request.
# This prevents rolled-back tuples or prior index modifications carrying
# forward into the next comparison mode.
for mode in baseline gin_on gin_off; do
 database="mission01_fresh_$mode"
 pg postgres -c "CREATE DATABASE $database TEMPLATE mission01_fresh_template"
 if [[ "$mode" = baseline ]]; then
  pg "$database" -c 'DROP INDEX public.media_lookup_product_gallery_idx,public.media_lookup_variant_key_idx,public.media_lookup_category_key_idx,public.media_lookup_visible_category_idx'
 elif [[ "$mode" = gin_on ]]; then
  pg "$database" -c 'ALTER INDEX public.media_lookup_product_gallery_idx SET (fastupdate=on)'
 fi
 pg "$database" -c 'VACUUM ANALYZE public.products, public.variants, public.categories'
 previous=0
 for n in 100 500 1000; do
  first=$((previous/100+1));last=$((n/100))
  pg "$database" -v mode="$mode" -v first="$first" -v last="$last" -v n="$n" <<'SQL'
SELECT set_config('request.jwt.claim.sub',actor::text,false),set_config('request.jwt.claim.role','authenticated',false) FROM mission01_fresh.params;
SET ROLE authenticated;
-- Each generated CALL executes and commits in its own top-level transaction.
SELECT format('CALL mission01_fresh.import_batch(%s)',i) FROM generate_series(:first,:last) i \gexec
CALL mission01_fresh.assert_denial(:n);
RESET ROLE;
CALL mission01_fresh.assert_data(:n);
ANALYZE public.products; ANALYZE public.variants; ANALYZE public.categories;
SELECT 'FRESH_IMPORT' marker,:'mode' mode,:n products,round(sum(elapsed_ms),3) total_ms,
 sum(buffers) buffers,sum(wal_bytes) wal_bytes,max(index_bytes) FILTER(WHERE batch=:last) index_bytes
FROM mission01_fresh.samples WHERE batch<=:last;
SET ROLE service_role;
CALL mission01_fresh.measure_reads(:n,:'mode');
RESET ROLE;
SELECT 'FRESH_READ' marker,:'mode' mode,n,scenario,count(*) samples,
 round(avg(elapsed_ms),3) mean_ms,round(percentile_cont(.95) WITHIN GROUP(ORDER BY elapsed_ms)::numeric,3) p95_ms,
 round(max(elapsed_ms),3) max_ms
FROM mission01_fresh.read_samples WHERE n=:n GROUP BY n,scenario ORDER BY scenario;
SQL
  previous="$n"
 done
 pg postgres -c "DROP DATABASE $database"
done
pg postgres -c 'DROP DATABASE mission01_fresh_template'
