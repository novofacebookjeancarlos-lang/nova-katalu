// Produce the exact operator checklist without touching any external system.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
execFileSync('node',['scripts/reconstrucao/verify.mjs','--final'],{stdio:'ignore'});
const i=JSON.parse(fs.readFileSync('docs/reconstrucao/eva/integration.json','utf8'));
const b=JSON.parse(fs.readFileSync('docs/reconstrucao/eva/baseline.json','utf8'));
const git=(...a)=>execFileSync('git',a,{encoding:'utf8'}).trim();
const sha=git('rev-parse','HEAD'),tree=git('rev-parse','HEAD^{tree}');
assert.equal(process.env.NOVA_KATALU_HOMOLOGATED_SHA,sha,'coordinator-approved SHA required');
assert.equal(process.env.NOVA_KATALU_HOMOLOGATED_TREE,tree,'coordinator-approved tree required');
assert(i.transition.length,'no coordinated schema transition');
console.log(JSON.stringify({project:b.project,worker:b.worker,domain:b.domain,sha,tree,expectedBefore:b.remoteVersions,applyOnly:i.transition.map(x=>({version:x.file.slice(0,14),path:'supabase/migrations/'+x.file,gitBlob:x.blob,owner:x.owner,requires:x.requires})),expectedAfter:[...b.remoteVersions,...i.transition.map(x=>x.file.slice(0,14))].sort(),warning:'Plan only. No official action. Verify preflight; reconcile test contracts only with operational approval; apply and record each exact version via coordinated migration process; verify postflight; publish only with final authorization.'},null,2));
