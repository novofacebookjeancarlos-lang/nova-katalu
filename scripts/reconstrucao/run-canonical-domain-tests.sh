#!/usr/bin/env bash
# The canonical migration replay has already installed the schema. Never uses remote DB.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && -z "${DATABASE_URL:-}${PGHOST:-}${PGSERVICE:-}${SUPABASE_DB_URL:-}${PGPASSWORD:-}" ]] || exit 2
name="${1:?isolated container}"; proof="${2:?proof directory}"
[[ "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$name")" = none ]]
db_name=eva_fixture
db(){ docker exec -i "$name" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$db_name" "$@"; }
db -Atqc 'select id from eva_isolated.marker' | grep -qx synthetic-only
db -Atqc "select current_setting('server_version_num')::int between 170000 and 179999" | grep -qx t
node --input-type=module <<'NODE' > "$proof/joint-plan.tsv"
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const j=JSON.parse(fs.readFileSync('docs/reconstrucao/eva/integration.json','utf8'));
const git=(...a)=>execFileSync('git',a,{encoding:'utf8'}).trim();
for(const t of j.evaSqlTests??[])assert.equal(j.jointPreview.financeTests.filter(f=>f.path===t.beforeFinanceTest).length,1);
for(const k of ['financeTests','operationsTests','additionalTestInputs']){
 for(const f of j.jointPreview[k].flatMap(f=>k==='financeTests'?[...(j.evaSqlTests??[]).filter(t=>t.beforeFinanceTest===f.path),f]:[f])){
  assert.match(f.path,/^(tests|scripts)\/[\w./-]+\.(sql|sh)$/);
  assert(!f.path.split('/').includes('..'));
  assert.equal(git('hash-object',f.path),f.blob);
  assert.equal(git('rev-parse','HEAD:'+f.path),f.blob);
  console.log([k,f.path].join('\t'));
 }
}
NODE
source scripts/reconstrucao/pg-joint-preview.sh
joint_tests
