#!/usr/bin/env bash
# Sourced only by pg-replay.sh in its disposable, disconnected PostgreSQL 17.
# No runtime authority and no migration. All candidate SQL comes from pinned sources.
joint_install(){
 [[ "${GITHUB_ACTIONS:-}" == true && "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$name")" == none ]]
 db -Atqc 'select id from eva_isolated.marker' | grep -qx synthetic-only
 node --input-type=module <<'NODE' > "$proof/joint-plan.tsv"
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const j=JSON.parse(fs.readFileSync('docs/reconstrucao/eva/integration.json','utf8'));
assert.equal(j.stage,'assembling');
const p=j.jointPreview;
const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
for(const n of ['adao','roberto','felipe']){
 const s=p.sources[n],dir='.eva-joint/'+n;
 assert.match(s.sha,/^[a-f0-9]{40}$/);assert.match(s.tree,/^[a-f0-9]{40}$/);
 assert.equal(git(dir,'rev-parse','HEAD'),s.sha);assert.equal(git(dir,'rev-parse','HEAD^{tree}'),s.tree);
}
assert.equal(p.installOrder.length,20);
for(const kind of ['installOrder','financeTests','operationsTests','additionalTestInputs']){
 for(const f of p[kind]){
  assert(['adao','roberto','felipe'].includes(f.owner));
  assert.match(f.path,/^(docs\/reconstrucao|tests|scripts)\/[\w./-]+\.(sql|sh)$/);
  assert(!f.path.split('/').includes('..'));
  const dir='.eva-joint/'+f.owner;
  assert.equal(git(dir,'rev-parse','HEAD:'+f.path),f.blob);
  assert.equal(git(dir,'hash-object',f.path),f.blob);
  console.log([kind,dir+'/'+f.path].join('\t'));
 }
}
NODE
 while IFS=$'\t' read -r kind path; do
  [[ "$kind" == installOrder ]] || continue
  echo "JOINT PREVIEW INSTALL $path"
  db --single-transaction --file=- < "$path"
 done < "$proof/joint-plan.tsv"
 db -Atqc 'select public.billing_commercial_release_marker()' | grep -qx roberto-adao-atomic-v3
 echo 'JOINT PREVIEW all 20 proposals compiled (not canonical migrations)'
}
joint_tests(){
 # Clone the same installed schema before any synthetic financial fixture.
 docker exec "$name" createdb -U postgres -T eva_fixture reconstruction
 local kind path
 while IFS=$'\t' read -r kind path; do
  [[ "$kind" == financeTests ]] || continue
  echo "JOINT FINANCE TEST $path"
  db --file=- < "$path"
  printf '%s\tPASS\n' "$path" >> "$proof/joint-results.tsv"
 done < "$proof/joint-plan.tsv"
 db_name=reconstruction
 db -Atqc 'select id from eva_isolated.marker' | grep -qx synthetic-only
 # The operational concurrency test uses Adão's historical harness contract.
 pg="$name"; temp="$proof"; FELIPE_ROOT="$(pwd)/.eva-joint/felipe"
 while IFS=$'\t' read -r kind path; do
  [[ "$kind" == operationsTests ]] || continue
  echo "JOINT OPERATIONS TEST $path"
  case "$path" in
   *.sql) db --file=- < "$path";;
   */felipe-concurrency.sh) source "$path";;
   *) exit 2;;
  esac
  printf '%s\tPASS\n' "$path" >> "$proof/joint-results.tsv"
 done < "$proof/joint-plan.tsv"
 echo 'JOINT PREVIEW FINANCE AND OPERATIONS PASS — synthetic only, no final acceptance'
}
