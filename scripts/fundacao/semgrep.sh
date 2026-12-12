#!/usr/bin/env bash
set -uo pipefail
target="$(realpath "$1")"
harness="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"; chmod 700 "$work"; trap 'rm -rf "$work"' EXIT
result=0
out="${EVA_SEMGREP_EVIDENCE_DIR:-}"
if [[ -n "$out" ]]; then mkdir -p "$out"; out="$(realpath "$out")"; fi
scan(){
 local id="$1" config="$2"
 local report="$work/$id.json"
 local code=0
 local targets=(src scripts supabase .github)
 if [[ -d "$target/docs/fundacao/eva/release-m09-migrations" ]]; then targets+=(docs/fundacao/eva/release-m09-migrations); fi
 (cd "$target"; semgrep scan --config "$config" --strict --error --metrics=off --no-rewrite-rule-ids --disable-version-check --quiet --json --output "$report" "${targets[@]}") > "$work/$id.log" 2>&1 || code=$?
 echo "Semgrep set=$id exit=$code"
 node --input-type=module -e 'import fs from "node:fs";try{let r=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));let findings=(r.results??[]).map(x=>({rule:x.check_id,path:x.path,line:x.start?.line,severity:x.extra?.severity}));let errors=(r.errors??[]).map(x=>({type:typeof x.type==="string"?x.type:Array.isArray(x.type)?String(x.type[0]).slice(0,80):"scanner-error",code:x.code,level:x.level,path:x.path??x.spans?.[0]?.file,line:x.spans?.[0]?.start?.line}));let evidence={findings,errors,scanExit:Number(process.argv[3])};console.log(JSON.stringify(evidence,null,2));if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(evidence,null,2));if(errors.length||findings.length)process.exitCode=1;}catch{console.log("No valid JSON; inspect private stderr locally");process.exitCode=1;}' "$report" "${out:+$out/$id.json}" "$code" || result=1
 [ "$code" = 0 ] || result=1
}
scan local "$harness/semgrep-rules.yml"
scan owasp p/owasp-top-ten
scan javascript p/javascript
scan typescript p/typescript
scan nodejs p/nodejs
scan secrets p/secrets
exit "$result"
