import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const p=process.argv[2];assert(p);
const read=f=>fs.readFileSync(p+'/'+f,'utf8').trim();
const m=JSON.parse(fs.readFileSync('docs/reconstrucao/eva/integration.json','utf8'));
const git=(...a)=>execFileSync('git',a,{encoding:'utf8'}).trim();
assert.equal(read('sha'),git('rev-parse','HEAD'));
assert.equal(read('tree'),git('rev-parse','HEAD^{tree}'));
// Public photo projection adds a mandatory scenario; all previous 45 remain required.
assert.equal(m.requiredScenarios.length,46);
assert.equal(new Set(m.requiredScenarios).size,46);
assert.equal(Object.keys(m.scenarioTests).length,46);
assert.deepEqual(Object.keys(m.scenarioTests).sort(),[...m.requiredScenarios].sort());
assert(m.requiredScenarios.includes('marketplace_motor_pg17'));
assert.deepEqual(m.scenarioTests.marketplace_motor_pg17,[
 {runner:'unit',path:'tests/marketplace-engine.test.mjs'},
 {runner:'pg-node',path:'tests/marketplace-motor-pg17.mjs'},
]);
assert.deepEqual(m.scenarioTests.premium_cache_authority_pg17,[{runner:'pg-sql',path:'tests/reconstrucao-premium-cache.pg17.sql'}]);
assert.deepEqual(m.scenarioTests.public_photo_limit_pg17,[{runner:'pg-sql',path:'tests/reconstrucao-public-photo-limit.pg17.sql'}]);
const pg=new Set(read('pg-tests.tsv').split('\n'));
const app=new Set(read('app-tests.tsv').split('\n'));
const scenarios=m.requiredScenarios.map(id=>{
 const tests=m.scenarioTests[id].flatMap(({path,runner})=>{
  const prefix=runner+'\t'+path;
  const entries=runner==='visual'?[390,768,1440,1920].map(w=>prefix+'\t'+w+'\tPASS'):[prefix+'\t'+(runner==='unit'?'PASS (npm test)':'PASS')];
  for(const row of entries)assert((runner.startsWith('pg-')?pg:app).has(row),id+' missing execution: '+row);
  return entries;
 });
 assert(tests.length,id);return {id,status:'PASS',tests};
});
assert.equal(read('independent-test-status.tsv'),'mp_checkout\t0\npg_recovery\t0');
assert.match(read('recovery-result.txt'),/PG17 logical restore.*: PASS \(synthetic only\)/);
assert.equal(read('recovery-catalog.diff'),'');
// The verifier is read-only. The CI shell owns the fixed artifact path.
process.stdout.write(JSON.stringify({sha:read('sha'),tree:read('tree'),status:'PASS',scenarios,externalProviders:'synthetic only',productionAuthorized:false},null,2)+'\n');
console.error('FINAL SCENARIO MATRIX PASS: 46/46, exact tree, registered test executions and recovery evidence');
