#!/usr/bin/env bash
# Run the actual Adão PostgreSQL 17 reconstruction with Felipe's operational
# candidates and Roberto's current sealed webhook admission, all in a detached
# Docker container with --network none. No official database, Asaas or R2 writes.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == "true" ]] || { echo 'ISOLATED_CI_ONLY'; exit 2; }
[[ -z "${DATABASE_URL:-}${SUPABASE_DB_URL:-}${PGHOST:-}${PGSERVICE:-}" ]] ||
  { echo 'REMOTE_DATABASE_FORBIDDEN'; exit 2; }
: "${ADAO_ROOT:?}${ROBERTO_ROOT:?}${FELIPE_ROOT:?}${ADAO_SHA:?}${ROBERTO_SHA:?}"
test "$(git -C "$ADAO_ROOT" rev-parse HEAD)" = "$ADAO_SHA"
test "$(git -C "$ROBERTO_ROOT" rev-parse HEAD)" = "$ROBERTO_SHA"
test "$(git -C "$FELIPE_ROOT" rev-parse HEAD)" = "${GITHUB_SHA:?}"
script="$ADAO_ROOT/scripts/reconstrucao/adao-pg17.sh"
test -f "$script"
# Patch ONLY the CI checkout of Adão's harness. Never commit a modified
# upstream file, bypass its controls, or weaken its economic test.
python3 - "$script" <<'PY'
import sys
from pathlib import Path
path=Path(sys.argv[1])
source=path.read_text()
anchors=(
    "echo 'PG17 Roberto fenced payment and atomic full-basket activation: PASS'",
    "echo 'PG17 Roberto fenced initial payment and atomic full-basket activation: PASS'",
)
assert sum(source.count(anchor) for anchor in anchors)==1, "Unexpected Adão PG17 harness revision"
suffix="""
echo 'Compiling Felipe contract derived directly from Adão rights'
db --single-transaction --file=- < "$FELIPE_ROOT/docs/reconstrucao/felipe/operational-access-adao-adapter.proposed.sql" >/dev/null
db --single-transaction --file=- < "$FELIPE_ROOT/docs/reconstrucao/felipe/operational-import.proposed.sql" >/dev/null
db --single-transaction --file=- < "$FELIPE_ROOT/docs/reconstrucao/felipe/operational-stock-mutex.proposed.sql" >/dev/null
db --single-transaction --file=- < "$FELIPE_ROOT/docs/reconstrucao/felipe/operational-media-temporary.proposed.sql" >/dev/null
db --single-transaction --file=- < "$FELIPE_ROOT/docs/reconstrucao/felipe/refund-no-automatic-restock.proposed.sql" >/dev/null
db --single-transaction --file=- < "$FELIPE_ROOT/docs/reconstrucao/felipe/unshipped-inventory-confirmation.proposed.sql" >/dev/null
db --single-transaction --file=- < "$FELIPE_ROOT/docs/reconstrucao/felipe/operational-category-single-writer.proposed.sql" >/dev/null
db --single-transaction --file=- < "$FELIPE_ROOT/docs/reconstrucao/felipe/operational-product-authority.proposed.sql" >/dev/null
echo 'Compiling Roberto single webhook admission (not new billing writer)'
db --single-transaction --file=- < "$ROBERTO_ROOT/docs/reconstrucao/roberto/webhook-admission.candidate.sql" >/dev/null
db -At -c 'SELECT public.billing_single_admission_ready()' | grep -qx t
# Roberto owns monetary AI admission/settlement. Compile and verify his new
# candidate in the same throwaway PG17 schema, without granting test credits.
db --single-transaction --file=- < "$ROBERTO_ROOT/docs/reconstrucao/roberto/ai-finance.candidate.sql" >/dev/null
db -At -c "SELECT to_regprocedure('public.finance_ai_reserve_operation(uuid,uuid,uuid,uuid,text,text,text,integer,integer)') IS NOT NULL" | grep -qx t
db -At -c "SELECT to_regprocedure('public.finance_ai_settle_operation(uuid,uuid,boolean,text,jsonb,text,text,jsonb)') IS NOT NULL" | grep -qx t
db -At -c "SELECT to_regprocedure('public.finance_ai_bulk_reserve(uuid,uuid,uuid,text,text,uuid[],integer,text)') IS NOT NULL" | grep -qx t
db -At -c "SELECT NOT has_function_privilege('authenticated','public.finance_ai_reserve_operation(uuid,uuid,uuid,uuid,text,text,text,integer,integer)','EXECUTE')" | grep -qx t
db -At -c "SELECT NOT has_function_privilege('authenticated','public.finance_ai_settle_operation(uuid,uuid,boolean,text,jsonb,text,text,jsonb)','EXECUTE')" | grep -qx t
db -At -c "SELECT public.ai_trial_remaining((SELECT id FROM public.stores WHERE slug='nova-rebuild'))" | grep -qx 0
echo 'PG17 Roberto canonical paid AI authority, RPC signatures and no-free ACL: PASS'
db --file=- < "$FELIPE_ROOT/tests/reconstrucao-felipe.pg17.sql"
db --file=- < "$FELIPE_ROOT/tests/reconstrucao-felipe-media.pg17.sql"
db --file=- < "$FELIPE_ROOT/tests/reconstrucao-felipe-mp.pg17.sql"
source "$FELIPE_ROOT/scripts/reconstrucao/felipe-concurrency.sh"
db --file=- < "$FELIPE_ROOT/tests/reconstrucao-felipe-stock.pg17.sql"
db --file=- < "$FELIPE_ROOT/tests/reconstrucao-felipe-unshipped.pg17.sql"
db --file=- < "$FELIPE_ROOT/tests/reconstrucao-felipe-categories.pg17.sql"
"""
path.write_text(source+"\n"+suffix)
PY
bash -n "$script"
(
 cd "$ADAO_ROOT"
 bash scripts/reconstrucao/adao-pg17.sh
)
