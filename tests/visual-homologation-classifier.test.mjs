import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { inspect } from 'node:util';
import { exactSignature, classifyResult, relevantPaths, graph, consolidate, criticalJobs } from '../scripts/classify-visual-homologation.mjs';
const cases=JSON.parse(readFileSync(new URL('../config/visual-legacy-baseline.json',import.meta.url))).knownPreexistingFailures.cases;
const status={code:1,signal:null,error:null};
function log(c,nav=false){
  const calls=[c.wait,...(Array.isArray(nav)?nav:nav?['    - waiting for '+JSON.stringify(c.navigation)+' navigation to finish...','    - navigated to '+JSON.stringify(c.navigation)]:[])];
  return [c.header,'Call log:',...calls,'','    at /runner/repo/'+c.script+':'+c.location+' {','  log: [',...calls.map((s,i)=>'    '+inspect(s)+(i<calls.length-1?',':'')),'  ],',"  name: 'TimeoutError'",'}',''].join('\n');
}
for(const c of cases)test('assinatura aprovada '+c.id,()=>{assert(exactSignature(c,status,log(c)));assert(exactSignature(c,status,log(c,true)));assert.equal(classifyResult(c,status,log(c),'failure'),'preexisting');});
const c=cases[0];
test('reprodução Google Shopping: espera genérica somente com destino aprovado comprovado',()=>{
  const upgrade=cases.find(item=>item.id==='upgrades');
  const generic='    - waiting for navigation to finish...';
  const arrived='    - navigated to '+JSON.stringify(upgrade.navigation);
  const raw=log(upgrade,[generic,arrived]);
  assert(exactSignature(upgrade,status,raw));
  assert.equal(classifyResult(upgrade,status,log(upgrade),'failure',['src/ui/tokens.css'],{status,raw}),'preexisting');
  for(const diagnostics of [[generic],[generic,arrived+'x'],[arrived,generic],[generic,generic],[generic,arrived,'    - unexpected diagnostic']]){
    const bad=log(upgrade,diagnostics);
    assert.equal(exactSignature(upgrade,status,bad),false);
    assert.equal(classifyResult(upgrade,status,log(upgrade),'failure',['src/ui/tokens.css'],{status,raw:bad}),'regression-or-unverified');
  }
  assert.equal(exactSignature(upgrade,status,raw.replaceAll('Google Shopping','Outro recurso')),false);
  assert.equal(exactSignature(upgrade,status,raw.replace(':54:74',':54:75')),false);
  assert.equal(exactSignature(upgrade,status,raw+'Error: unexpected failure'),false);
});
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

test('real Git graph does not treat the generated route registry as a rendered dependency of every route',()=>{
  const temp=mkdtempSync(join(tmpdir(),'homologation-deps-')),cwd=process.cwd();
  try{
    process.chdir(temp);
    const git=(...args)=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
    git('init','-q');
    const files={
      'src/router.tsx':'import { routeTree } from "./routeTree.gen";',
      'src/routeTree.gen.ts':'import "./routes/index"; import "./routes/other";',
      'src/routes/__root.tsx':'import "../styles.css";',
      'src/styles.css':'@import "./shared.css";',
      'src/shared.css':'.shared{}',
      'src/routes/index.tsx':'import "../landing/plan";',
      'src/landing/plan.tsx':'export const plan=1;',
      'src/routes/other.tsx':'import "../other/screen";',
      'src/other/screen.tsx':'export const screen=1;',
      [c.script]:'const fixture=require("./plan-fixture.cjs");',
      'tests/plan-fixture.cjs':'module.exports={};'
    };
    for(const [path,body] of Object.entries(files)){mkdirSync(dirname(path),{recursive:true});writeFileSync(path,body);}
    git('add','.');git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','dependency fixture');
    const r=graph(git('rev-parse','HEAD'),c);
    assert.equal(r.uncertain,false);
    assert(r.reached.has('src/routeTree.gen.ts'));
    assert(r.reached.has('src/landing/plan.tsx'));
    assert(r.reached.has('src/shared.css'));
    assert(r.reached.has('tests/plan-fixture.cjs'));
    assert(!r.reached.has('src/other/screen.tsx'));
    assert.deepEqual(relevantPaths(['src/other/screen.tsx','src/landing/plan.tsx'],r.reached,r.uncertain),['src/landing/plan.tsx']);
  }finally{process.chdir(cwd);rmSync(temp,{recursive:true,force:true});}
});
