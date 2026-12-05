#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" = true && "${CI:-}" = true && -z "${DATABASE_URL:-}${PGHOST:-}${PGPASSWORD:-}" ]]
name="${1:?}"
[[ "$name" =~ ^eva-reconstruction-pg-[0-9]+-[0-9]+$ ]]
[[ "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$name")" = none ]]
{ printf 'BEGIN;\n'; cat docs/reconstrucao/eva/product-editor-authenticated.pg17.sql tests/product-editor-authenticated.pg17.sql; printf 'ROLLBACK;\n'; } |
 docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U postgres -d eva_fixture
