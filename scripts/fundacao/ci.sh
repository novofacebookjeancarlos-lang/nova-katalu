#!/usr/bin/env bash
# Local or isolated CI only; no deploy, no hosted database, no real payments.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)" || exit 2
status=0
run() { printf '\n--- %s ---\n' "$1"; shift; "$@" || status=1; }
run inventory node scripts/fundacao/audit.mjs
run install npm ci
run typecheck npm run check
run architecture node scripts/check-architecture.mjs
run foundation node --test tests/security-foundation/*.test.mjs
run regression npm test
run build npm run build
run client-secrets node scripts/check-client-secrets.mjs
run dependencies npm audit --audit-level=high
report="$(mktemp)" || exit 2
chmod 600 "$report"
trap 'rm -f "$report"' EXIT
run semgrep semgrep scan --config p/owasp-top-ten --config p/secrets --error --metrics=off --quiet --json --output "$report" src scripts .github
node -e 'const fs=require("node:fs");try{const r=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));console.log("Semgrep: "+(r.results??[]).length+" alertas, "+(r.errors??[]).length+" erros; revisar relatório em ambiente privado.");}catch{console.error("Semgrep não gerou relatório válido.");process.exitCode=1}' "$report" || status=1
exit "$status"
