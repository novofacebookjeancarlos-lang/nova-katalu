#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" = true ]] || exit 2
cd "$(git rev-parse --show-toplevel)"
test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
git diff --exit-code HEAD --
test ! -e docs/fundacao/eva/m09-overlays/manifest.json
test ! -e docs/fundacao/eva/m09-media-service.reviewed.ts.txt
test ! -e src/features/security-foundation/media-handler.server.ts
if git grep -n -E 'ControlCode|control/access-code|\./access-code' -- src; then exit 1; fi
node scripts/fundacao/verify-release-candidate.mjs integrated
node scripts/fundacao/verify-m09-migration-package.mjs
sha256sum package-lock.json
echo "Materialized candidate SHA $(git rev-parse HEAD) tree $(git rev-parse HEAD^{tree}); no merges, patches, or deployment"
