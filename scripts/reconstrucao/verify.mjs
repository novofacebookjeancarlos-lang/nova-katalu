import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const dir='docs/reconstrucao/eva';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const baseline=read(dir+'/baseline.json'), integration=read(dir+'/integration.json');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:32*1024*1024}).trim();
const blob=p=>{const b=fs.readFileSync(p);return createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')};
const final=process.argv.includes('--final');
assert.equal(integration.base,baseline.base);
assert.equal(baseline.project,'kzimrbknxnmczssirguu');
assert.equal(baseline.worker,'nova-katalu');
assert.equal(baseline.domain,'kataluu.com.br');
assert.equal(git('rev-parse',baseline.base+'^{tree}'),baseline.tree);
execFileSync('git',['merge-base','--is-ancestor',baseline.base,'HEAD']);
assert.equal(baseline.migrationOrder.length,124);
const dirSql='supabase/migrations/';
const history=new Set();
for(const x of baseline.migrationOrder){assert(!history.has(x.file),x.file);history.add(x.file);assert.equal(git('rev-parse',baseline.base+':'+dirSql+x.file),x.blob,x.file);assert.equal(blob(dirSql+x.file),x.blob,'historical migration altered: '+x.file)}
const added=fs.readdirSync(dirSql).filter(f=>f.endsWith('.sql')&&!history.has(f)).sort();
const versions=new Set(baseline.migrationOrder.map(x=>x.file.slice(0,14)));
for(const f of added){assert.match(f,/^\d{14}_[a-zA-Z0-9_]+\.sql$/);const version=f.slice(0,14);assert(version>'20261204200019'&&!versions.has(version),'migration order/collision: '+f);versions.add(version)}
const transition=integration.transition;
const postReleaseManifest=read(dir+'/post-release-migrations.json');
assert.equal(postReleaseManifest.version,1,'post-release migration ledger version');
const postRelease=postReleaseManifest.entries;
assert(Array.isArray(postRelease),'post-release migrations must be an append-only list');
assert.deepEqual([...transition.map(x=>x.file),...postRelease.map(x=>x.file)],added,
  'every migration must be recorded without modifying the frozen reconstruction transition');
for(const x of transition){assert(integration.owners[x.owner],x.file);assert.equal(blob(dirSql+x.file),x.blob,x.file);assert(Array.isArray(x.requires)&&x.requires.every(d=>history.has(d)),x.file+' has missing or later dependency');history.add(x.file)}
for(const x of postRelease){
 assert.equal(integration.stage,'integrated','post-release migrations require a finished reconstruction');
 assert.match(x.file,/^\\d{14}_[a-zA-Z0-9_]+\\.sql$/);
 assert(integration.owners[x.owner],x.file);
 assert.equal(blob(dirSql+x.file),x.blob,'post-release migration content changed: '+x.file);
 assert(Array.isArray(x.requires)&&x.requires.every(d=>history.has(d)),x.file+' has an unknown or later dependency');
 assert(!history.has(x.file),'duplicate migration '+x.file);
 history.add(x.file);
}
if(process.argv.includes('--preview-order')||process.argv.includes('--preview-tests')){
 assert.equal(integration.stage,'assembling','preview is not a final transition');
 const preview=integration.previewProposals??[];
 for(const x of preview){
  assert.match(x.path,/^docs\/reconstrucao\/(adao|roberto|felipe)\/[a-zA-Z0-9_.-]+\.sql$/);
  const snap=integration.assemblySnapshots[x.owner];assert(snap&&snap.sha===x.sourceSha);
  execFileSync('git',['merge-base','--is-ancestor',x.sourceSha,'HEAD']);
  assert.equal(git('rev-parse',x.sourceSha+':'+x.path),x.blob);
  assert.equal(blob(x.path),x.blob);
  if(x.integratedPath){assert.match(x.integratedPath,/^docs\/reconstrucao\/eva\/[a-zA-Z0-9_.-]+\.sql$/);assert.equal(blob(x.integratedPath),git('rev-parse','HEAD:'+x.integratedPath),'integrated preview must be tracked');}
 }
 for(const x of integration.previewSqlTests??[]){assert.match(x.path,/^(tests|scripts\/fundacao)\/[a-zA-Z0-9_.-]+\.sql$/);assert.equal(blob(x.path),x.blob);assert.equal(git('rev-parse','HEAD:'+x.path),x.blob)}
 console.log((process.argv.includes('--preview-order')?preview:integration.previewSqlTests??[]).map(x=>x.integratedPath??x.path).join('\n'));process.exit(0);
}
if(transition.length){
 const domain=integration.jointPreview.installOrder, eva=integration.evaIntegrationMigrations??[];
 assert.equal(transition.length,domain.length+eva.length,'canonical transition must include all reviewed proposals and exact Eva integration migrations');
 for(const [i,m] of transition.slice(0,domain.length).entries()){
  const p=integration.jointPreview.installOrder[i];
  assert.equal(m.owner,p.owner);assert.equal(m.sourcePath,p.path);assert.equal(m.sourceSha,integration.jointPreview.sources[p.owner].sha);assert.equal(m.blob,p.blob);assert.equal(blob(p.path),p.blob);
  if(final)assert.equal(git('rev-parse',m.sourceSha+':'+p.path),p.blob);
 }
}
for(const [i,p] of (integration.evaIntegrationMigrations??[]).entries()){
 const m=transition[integration.jointPreview.installOrder.length+i];
 assert.equal(m.owner,'eva');assert.equal(m.sourcePath,p.path);assert.equal(m.blob,p.blob);
 assert.match(p.path,/^docs\/reconstrucao\/eva\/[\w.-]+\.sql$/);
 assert.equal(blob(p.path),p.blob);assert.equal(git('rev-parse','HEAD:'+p.path),p.blob);
}
if(final)assert(!(integration.previewProposals??[]).length,'review-only proposals must be materialized in coordinated transition');
if(process.argv.includes('--order')){console.log([...baseline.migrationOrder.map(x=>x.file),...added].join('\n'));process.exit(0)}
if(final){
 assert.equal(integration.stage,'integrated');
 const acceptance=read(dir+'/handoff-acceptance.json');
 assert.equal(acceptance.base,baseline.base);
 assert.equal(acceptance.version,1);
 assert.deepEqual(Object.keys(acceptance.owners).sort(),['adao','felipe','miguel','roberto']);
 const evidence=acceptance.reviewedEvidence;
 assert.match(evidence.sha,/^[a-f0-9]{40}$/);assert.equal(git('rev-parse',evidence.sha+'^{tree}'),evidence.tree);
 execFileSync('git',['merge-base','--is-ancestor',evidence.sha,'HEAD']);
 for(const k of ['integratedRun','pgJob','securityJob','jointJob','visualRun','visualJob','proofArtifact','jointArtifact','securityArtifact'])assert(Number.isSafeInteger(evidence[k])&&evidence[k]>0,k);
 const external=new Map();
 for(const p of acceptance.releasePrerequisites){assert.match(p.id,/^[a-z][a-z0-9_]*$/);assert(!external.has(p.id));assert(p.description.length>20);assert.equal(p.blockingRelease,true);assert(['open','resolved'].includes(p.state));if(p.state==='resolved')assert(typeof p.evidence==='string'&&p.evidence.length>20);external.set(p.id,p);}
 if([...external.values()].some(p=>p.state==='open'))assert.equal(integration.productionAuthorized,false,'external prerequisites remain open');
 for(const owner of ['adao','roberto','felipe','miguel']){
  const d=integration.deliveries[owner];assert(d&&/^[a-f0-9]{40}$/.test(d.sha)&&/^[a-f0-9]{40}$/.test(d.tree),'missing delivery '+owner);
  assert.equal(git('rev-parse',d.sha+'^{tree}'),d.tree);
  execFileSync('git',['merge-base','--is-ancestor',baseline.base,d.sha]);execFileSync('git',['merge-base','--is-ancestor',d.sha,'HEAD']);
  const hp='docs/reconstrucao/'+owner+'/handoff.json';
  assert.equal(git('rev-parse',d.sha+':'+hp),blob(hp),'handoff changed after delivery '+owner);
  const h=read(hp);assert.equal(h.owner,owner==='felipe'?'Felipe — reconstrucao/felipe-operacoes — PR #147 (NO MERGE / NO DEPLOY)':owner);assert.equal(h.base,baseline.base);
  for(const k of ['replacements','migrations','sharedChanges','tests','removedRuntimeSymbols','removedDatabaseObjects','pending'])assert(Array.isArray(h[k]),owner+': '+k);
  assert(h.tests.length&&h.replacements.length,owner+' missing replacement/test evidence');assert(h.configuration&&typeof h.configuration==='object');const a=acceptance.owners[owner];
  assert.equal(a.disposition,'accepted_for_candidate');assert.equal(d.disposition,a.disposition);
  assert.equal(a.sha,d.sha);assert.equal(a.tree,d.tree);assert.equal(a.handoffBlob,blob(hp));assert.equal(d.handoffBlob,a.handoffBlob);
  assert.equal(a.pending.length,h.pending.length,owner+' unresolved or omitted handoff items');
  for(const [idx,item] of h.pending.entries()){
   const closure=a.pending[idx];assert.equal(closure.index,idx);assert.deepEqual(closure.original,item);
   assert(typeof closure.evidence==='string'&&closure.evidence.length>20,owner+' evidence missing');
   assert(['verified_integration','external_release_prerequisite'].includes(closure.disposition));
   if(closure.disposition==='external_release_prerequisite'){assert(external.has(closure.prerequisite),owner+' untracked external blocker');}
   else assert(!closure.prerequisite);
  }
 }
 for(const p of integration.legacyFiles)assert(!fs.existsSync(p),'retired runtime file remains: '+p);
 const runtime=git('ls-files','src').split('\n').filter(p=>/\.[cm]?[jt]sx?$/.test(p));
 for(const p of runtime){const s=fs.readFileSync(p,'utf8');for(const symbol of integration.legacyRuntimeSymbols)assert(!s.includes(symbol),'retired runtime symbol '+symbol+' in '+p)}
 const runners=new Set(['unit','node','pg-sql','pg-shell','pg-node','visual']);
 const seen=new Map();
 for(const id of integration.requiredScenarios){
  const tests=integration.scenarioTests[id];assert(Array.isArray(tests)&&tests.length,'missing executable scenario: '+id);
  for(const test of tests){
   assert(test&&runners.has(test.runner),'unknown runner '+id);const p=test.path;
   assert.match(p,/^(tests|scripts\/reconstrucao)\/[\w./-]+\.(mjs|cjs|sql|sh)$/);
   assert(!p.split('/').includes('..')&&fs.existsSync(p),'missing test '+p);
   assert.equal(git('rev-parse','HEAD:'+p),blob(p),'test not exact tracked blob '+p);
   const suffix={unit:/^tests\/[^/]+\.test\.mjs$/,node:/\.(mjs|cjs)$/, 'pg-sql':/\.sql$/, 'pg-shell':/\.sh$/, 'pg-node':/\.mjs$/,visual:/\.(mjs|cjs)$/}[test.runner];
   assert(suffix.test(p),'runner/path mismatch '+p);
   assert(!seen.has(p)||seen.get(p)===test.runner,'test has conflicting runners '+p);seen.set(p,test.runner);
  }
 }
 for(const runner of ['unit','pg-sql','pg-shell','pg-node','visual'])assert([...seen.values()].includes(runner),'missing integrated test kind '+runner);
 if(process.argv.includes('--test-plan')){
  // The HTTP fixture clones a pristine schema. Domain tests seed finance and
  // operations fixtures; race and MP run after the shared domain suites.
  const priority=(p,r)=>r==='pg-sql'?0:p==='tests/roberto-canonical-http-pg17.mjs'?1:p==='scripts/reconstrucao/run-canonical-domain-tests.sh'?2:p==='tests/roberto-renewal-race.pg17.sh'?3:r==='pg-node'||r==='pg-shell'?4:5;
  for(const [p,runner] of [...seen].sort((a,b)=>priority(...a)-priority(...b)))console.log(runner+'\t'+p);
  process.exit(0);
 }
}
console.log(JSON.stringify({base:baseline.base,sha:git('rev-parse','HEAD'),tree:git('rev-parse','HEAD^{tree}'),historical:baseline.migrationOrder.length,newMigrations:added.length,stage:integration.stage,finalGate:final?'verified manifest only; execution required':'NOT HOMOLOGATED'},null,2));
