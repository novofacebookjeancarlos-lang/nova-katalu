#!/usr/bin/env bash
# Sourced only after PostgreSQL 17 fixture and both candidate SQL files.
# Requires disposable pg container and db() from Adão's isolated harness.
set -euo pipefail
: "${pg:?}${temp:?}${FELIPE_ROOT:?}"
first="$temp/felipe-first.out"
second="$temp/felipe-second.out"
docker exec -i "$pg" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d reconstruction \
  < "$FELIPE_ROOT/tests/reconstrucao-felipe-race-first.pg17.sql" > "$first" 2>&1 &
writer=$!
# Synchronize on the real first transaction having inserted its last product
# while holding the tenant row lock; never rely only on an arbitrary sleep.
ready=false
for _ in $(seq 1 100); do
 if grep -q FELIPE_FIRST_WRITE_LOCK_HELD "$first" 2>/dev/null; then ready=true; break; fi
 if ! kill -0 "$writer" 2>/dev/null; then break; fi
 sleep 0.1
done
if [[ "$ready" != true ]]; then
 cat "$first"; wait "$writer" || :; echo 'FELIPE_FIRST_WRITER_NOT_READY'; exit 1
fi
if docker exec -i "$pg" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d reconstruction \
 < "$FELIPE_ROOT/tests/reconstrucao-felipe-race-second.pg17.sql" > "$second" 2>&1; then
 cat "$first" "$second"
 echo 'FELIPE_CONCURRENT_LIMIT_BYPASS: second insert was accepted'; exit 1
fi
wait "$writer"
if ! grep -q COMMERCIAL_LIMIT_REACHED "$second"; then
 cat "$second"; echo 'FELIPE_SECOND_WRITER_FAILED_FOR_WRONG_REASON'; exit 1
fi
n="$(db -At -c "SELECT count(*)::integer FROM public.products p JOIN public.stores s ON s.id=p.store_id WHERE s.slug='nova-rebuild'")"
expected="$(db -At -c "SELECT (commercial_private.rights(s.id)->'limits'->>'products')::int FROM public.stores s WHERE s.slug='nova-rebuild'")"
if [[ "$n" != "$expected" ]]; then
 echo "FELIPE_LAST_SLOT_WRONG_COUNT: $n"; exit 1
fi
n="$(db -At -c "SELECT count(*)::integer FROM public.catalog_imports i JOIN public.stores s ON s.id=i.store_id WHERE s.slug='nova-rebuild'")"
if [[ "$n" != 4 ]]; then
 echo "FELIPE_LAST_SLOT_WRONG_RECEIPTS: $n"; exit 1
fi
# The winning digest can be retried at capacity. The failed digest must NOT
# have left a receipt; no partial product, category or stock write survived.
db -At <<'SQL' | grep -qx f
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',false);
SELECT set_config('request.jwt.claim.role','authenticated',false);
SELECT public.commercial_import_catalog_atomic(
 (SELECT id FROM public.stores WHERE slug='nova-rebuild'),repeat('6',64),
 ARRAY['CSV'],jsonb_build_array(jsonb_build_object('name','Último produto 6',
 'category','CSV','description','Teste de corrida real',
 'price_cents',1200,'photos','[]'::jsonb,
 'variants',jsonb_build_array(jsonb_build_object('label','Única','stock',1)))),
 '[]'::jsonb);
SQL
echo 'PG17 FELIPE: last slot race, atomic import, duplicate replay, single stock writer PASS'
