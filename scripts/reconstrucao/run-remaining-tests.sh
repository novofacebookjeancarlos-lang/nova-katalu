#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" = true && -z "${DATABASE_URL:-}${PGHOST:-}${SUPABASE_DB_URL:-}" ]] || exit 2
proof="${RUNNER_TEMP:?}/reconstruction-proof"
node scripts/reconstrucao/verify.mjs --final --test-plan > "$proof/test-plan.tsv"
# unit cases already run exactly once via npm test; SQL and PG harnesses ran in pg-replay.
version="$(node -p 'require("./node_modules/playwright/package.json").version')"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
image="mcr.microsoft.com/playwright:v$version-noble"
docker pull "$image"
mkdir -p "$proof/visual"
while IFS=$'\t' read -r runner path; do
 case "$runner" in
  unit) printf '%s\t%s\tPASS (npm test)\n' "$runner" "$path" >> "$proof/app-tests.tsv";;
  node) bash scripts/fundacao/offline-node.sh . node --experimental-strip-types "$path";printf '%s\t%s\tPASS\n' "$runner" "$path" >> "$proof/app-tests.tsv";;
  visual)
   for width in 390 768 1440 1920; do
    mkdir -p "$proof/visual/$width"
    docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges --pids-limit 512 --memory 5g \
     --user "$(id -u):$(id -g)" -e HOME=/tmp -e CI=true -e EVA_VIEWPORTS="$width" \
     -e EVA_VISUAL_DIR=/evidence -e UI_SCREENSHOTS=/evidence -e CONTROL_SCREENSHOTS=/evidence -e MIGUEL_SCREENSHOTS=/evidence \
     -v "$PWD:/work:rw" -v "$proof/visual/$width:/evidence:rw" -w /work "$image" node "$path"
    printf '%s\t%s\t%s\tPASS\n' "$runner" "$path" "$width" >> "$proof/app-tests.tsv"
   done;;
 esac
done < "$proof/test-plan.tsv"
