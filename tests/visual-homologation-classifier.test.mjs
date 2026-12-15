import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inspect } from 'node:util';
import { exactSignature, classifyResult, relevantPaths, consolidate, criticalJobs } from '../scripts/classify-visual-homologation.mjs';
const cases=JSON.parse(readFileSync(new URL('../config/visual-legacy-baseline.json',import.meta.url))).knownPreexistingFailures.cases;
const status={code:1,signal:null,error:null};
function log(c,nav=false){
  const calls=[c.wait,...(nav?['    - waiting for '+JSON.stringify(c.navigation)+' navigation to finish...','    - navigated to '+JSON.stringify(c.navigation)]:[])];
  return [c.header,'Call log:',...calls,'','    at /runner/repo/'+c.script+':'+c.location+' {','  log: [',...calls.map((s,i)=>'    '+inspect(s)+(i<calls.length-1?',':'')),'  ],',"  name: 'TimeoutError'",'}',''].join('\n');
}
for(const c of cases)test('assinatura aprovada '+c.id,()=>{assert(exactSignature(c,status,log(c)));assert(exactSignature(c,status,log(c,true)));assert.equal(classifyResult(c,status,log(c),'failure'),'preexisting');});
const c=cases[0];
test('seletor, linha, coluna, timeout e tipo diferentes bloqueiam',()=>{
  for(const raw of [log(c).replaceAll('Monte seu plano','Outro texto'),log(c).replace(':29:64',':30:64'),log(c).replace(':29:64',':29:65'),log(c).replace('30000ms','20000ms'),log(c).replace("'TimeoutError'","'AssertionError'")])assert.equal(classifyResult(c,status,raw,'failure'),'unknown');
});
test('erro adicional, log ausente, exit divergente e cancelamento bloqueiam',()=>{
  for(const raw of ['', 'Error: other\n'+log(c),log(c)+'\nError: other'])assert.equal(classifyResult(c,status,raw,'failure'),'unknown');
  assert.equal(classifyResult(c,{code:2},log(c),'failure'),'unknown');
  assert.equal(classifyResult(c,status,log(c),'skipped'),'unknown');
  assert.equal(classifyResult(c,{code:1,signal:'SIGTERM'},log(c),'failure'),'unknown');
});
test('teste aprovado mantém resultado real e não exige baseline',()=>assert.equal(classifyResult(c,{code:0},'','success',['src/x.ts']),'passed'));
test('mudança relevante exige reprodução, baseline verde ou erro diferente bloqueia',()=>{
  assert.equal(classifyResult(c,status,log(c),'failure',['src/x.ts']),'recheck-required');
  assert.equal(classifyResult(c,status,log(c),'failure',['src/x.ts'],{status:{code:0},raw:''}),'regression-or-unverified');
  assert.equal(classifyResult(c,status,log(c),'failure',['src/x.ts'],{status,raw:log(c).replace('30000ms','40000ms')}),'regression-or-unverified');
  assert.equal(classifyResult(c,status,log(c),'failure',['src/x.ts'],{status,raw:log(c)}),'preexisting');
});
test('somente dependências alcançadas, configuração compartilhada ou resolução incerta acionam revisão',()=>{
  const changed=['scripts/measure.mjs','src/screen.tsx','src/other.tsx','package-lock.json'];
  assert.deepEqual(relevantPaths(changed,new Set(['src/screen.tsx'])),['package-lock.json','src/screen.tsx']);
  assert.deepEqual(relevantPaths(changed,new Set(),true),['package-lock.json','src/other.tsx','src/screen.tsx']);
});
const green=()=>({...Object.fromEntries(criticalJobs.map(j=>[j,{result:'success'}])),quality:{result:'failure',outputs:{verdict:'accepted',known_count:'5',classification_artifact:'success'}}});
test('cinco falhas conhecidas permanecem vermelhas; parecer consolidado aceito',()=>{assert.equal(consolidate(green()).verdict,'accepted');});
test('falha crítica, falta de artefato, resultado inconsistente e evidência ausente bloqueiam',()=>{
  for(const n of criticalJobs){const r=green();r[n].result='failure';assert.equal(consolidate(r).verdict,'blocked');}
  for(const key of ['verdict','classification_artifact','known_count']){const r=green();delete r.quality.outputs[key];assert.equal(consolidate(r).verdict,'blocked');}
  const r=green();r.quality.result='success';assert.equal(consolidate(r).verdict,'blocked');
});
