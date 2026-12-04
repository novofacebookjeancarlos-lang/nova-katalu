#!/usr/bin/env bash
# Scratch-only syntax probes. Never substitute these for the original scan.
set -euo pipefail
d="$(mktemp -d)"
trap 'rm -rf "$d"' EXIT
for f in src/routes/checkout.tsx src/features/commercial-core/contracts.ts; do
  n="$(basename "$f")"
  cp "$f" "$d/$n"
  python3 - "$d/$n" <<'PY'
import sys,pathlib
p=pathlib.Path(sys.argv[1])
s=p.read_text()
if p.name=='checkout.tsx':
  s=s.replace('href="/painel?secao=produtos&novo=true"', 'href={"/painel?secao=produtos&novo=true"}')
else:
  s=s.replace("readonly import('./coverage.ts').FinancialObservation[]","readonly FinancialObservation[]")
  s="import type { FinancialObservation } from './coverage.ts';\n"+s
p.write_text(s)
PY
  for variant in "$f" "$d/$n"; do
    echo "PARSER_PROBE $variant"
    semgrep scan --config scripts/fundacao/semgrep-rules.yml --strict --json --metrics=off --disable-version-check "$variant" > "$d/report.json" 2>/dev/null || true
    node -e 'const x=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log(JSON.stringify({errors:x.errors,findings:x.results.length}))' "$d/report.json"
  done
done
