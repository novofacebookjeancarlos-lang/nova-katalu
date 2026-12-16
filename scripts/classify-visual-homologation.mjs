import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, openSync, closeSync, mkdtempSync, rmSync, appendFileSync } from 'node:fs';
import { join, resolve, posix } from 'node:path';
import { tmpdir } from 'node:os';
import { inspect } from 'node:util';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const registryPath='config/visual-legacy-baseline.json';
const installationBase='7123272b2706021acb7d49f4c31d2db0623b77c0';
const ids=['planos','previa-planos','upgrades','ia','pedidos'];
export const criticalSteps=['checkout','sha','setup','engine','install','typecheck','architecture','unit','build','client_secrets','browser','evidence','classifier_tests','ui','control','visual_artifact'];
export const criticalJobs=['secrets','visual-authority','f04-initial-application','f04-reference-audit','f02-residual-overflow','f02-audit-source','f02-compatibility','f02-checkout-matrix','f02-compare','legacy-ratchet'];
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:128*1024*1024}).trimEnd();
const output=process.env.HOMOLOGATION_DIR||'artifacts/homologation';
function exactSha(s){if(!/^[a-f0-9]{40}$/.test(s||''))throw Error('SHA ausente/inválido');return s;}
function readRegistry(base,head) {
  exactSha(base);exactSha(head);
  // After installation, the PR base is the authority; candidate edits cannot grant exemptions.
  let raw;
  if(base===installationBase)raw=git('show',head+':'+registryPath);
  else raw=git('show',base+':'+registryPath);
  const r=JSON.parse(raw).knownPreexistingFailures;
  if(!r||r.cases?.map(c=>c.id).join(',')!==ids.join(',')||!r.cases.every(c=>c.script&&c.location&&c.header&&c.wait&&c.baselineJob&&c.baselineRun&&c.route))throw Error('Registro de assinaturas aprovado incompleto');
  git('merge-base','--is-ancestor',exactSha(r.evidenceSha),base);
  return r;
}

// Accept only the complete Playwright failure shape. Optional navigation lines
// are diagnostic timing, not a different error. Extra errors/stdout fail closed.
export function exactSignature(test,status,raw) {
  if(status.code!==1||status.signal||status.error)return false;
  const lines=raw.trim().replace(/\r\n/g,'\n').split('\n');
  if(lines[0]!==test.header||lines[1]!=='Call log:'||lines[2]!==test.wait)return false;
  const stack=lines.findIndex((s,i)=>i>=3&&s.startsWith('    at '));
  if(stack<3||!lines[stack].endsWith('/'+test.script+':'+test.location+' {')||!/^    at \//.test(lines[stack]))return false;
  const calls=lines.slice(2,stack).filter(s=>s!=='');
  const nav=JSON.stringify(test.navigation);
  const namedWait='    - waiting for '+nav+' navigation to finish...';
  const genericWait='    - waiting for navigation to finish...';
  const arrived='    - navigated to '+nav;
  // Playwright can emit a URL-less wait while navigation is in flight.
  // Accept it only when the next diagnostic proves the exact approved destination.
  const diagnostics=calls.slice(1);
  const allowed=[[],[namedWait],[arrived],[namedWait,arrived],[genericWait,arrived]];
  if(!allowed.some(sequence=>JSON.stringify(sequence)===JSON.stringify(diagnostics)))return false;
  const array=calls.map((s,i)=>'    '+inspect(s)+(i<calls.length-1?',':''));
  const tail=['  log: [',...array,'  ],',"  name: 'TimeoutError'",'}'];
  return JSON.stringify(lines.slice(stack+1))===JSON.stringify(tail);
}
export function classifyResult(test,status,raw,outcome,relevant=[],baseline=null) {
  if(!status||!['success','failure'].includes(outcome))return 'unknown';
  if(status.code===0&&!status.signal&&!status.error&&outcome==='success')return 'passed';
  if(outcome!=='failure'||!exactSignature(test,status,raw))return 'unknown';
  if(relevant.length&&!baseline)return 'recheck-required';
  if(relevant.length&&(!exactSignature(test,baseline.status,baseline.raw)))return 'regression-or-unverified';
  return 'preexisting';
}

const globalRelevant=/^(?:package(?:-lock)?\.json$|(?:vite|nitro|wrangler|tsconfig|postcss|tailwind)(?:[.\-]|$)|\.env(?:\.|$)|src\/(?:routeTree\.gen\.ts|lib\/|ui\/|styles\/)|supabase\/|public\/|config\/(?!visual-legacy-baseline\.json$))/;
export function relevantPaths(changed,reachable,uncertain=false) {
  return changed.filter(p=>globalRelevant.test(p)||reachable.has(p)||(uncertain&&p.startsWith('src/'))).sort();
}
export function graph(ref,test) {
  const ts=require('typescript');
  const files=new Set(git('ls-tree','-rz','--name-only',ref).split('\0').filter(Boolean));
  const reached=new Set(),todo=['src/routes/__root.tsx','src/styles.css',test.route,test.script,'src/router.tsx'].filter(p=>files.has(p));
  let uncertain=false;
  while(todo.length){
    const p=todo.pop();if(reached.has(p))continue;reached.add(p);
    // The generated route registry is a global dependency, not evidence that every
    // other route renders in this test. Its own changes still invalidate all cases.
    if(p==='src/routeTree.gen.ts')continue;
    if(!/\.(?:[cm]?[jt]sx?|css)$/.test(p))continue;
    const s=git('show',ref+':'+p);
    if(/\bimport\.meta\.glob\s*\(|\bimport\s*\(\s*[^"'`\s]/.test(s))uncertain=true;
    const imports=p.endsWith('.css')?[...s.matchAll(/@import\s+(?:url\(\s*)?["']([^"']+)["']/g)].map(m=>m[1]):ts.preProcessFile(s,true,true).importedFiles.map(x=>x.fileName);
    for(const spec of imports){
      const clean=spec.split(/[?#]/)[0];
      let local=clean.startsWith('.')?posix.normalize(posix.join(posix.dirname(p),clean)):/^[@~]\//.test(clean)?'src/'+clean.slice(2):null;
      if(!local)continue;
      const target=[local,...['.ts','.tsx','.js','.jsx','.mjs','.cjs','.css','.json','/index.ts','/index.tsx','/index.js'].map(ext=>local+ext)].find(x=>files.has(x));
      if(target)todo.push(target);else uncertain=true;
    }
  }
  return {reached,uncertain};
}
function getChanges(base,head,test,changed) {
  if(!changed.some(p=>globalRelevant.test(p)||p.startsWith('src/')||(p.startsWith('tests/')&&!/^tests\/visual-(?:legacy-ratchet|homologation-classifier)\.test\.mjs$/.test(p))))return [];
  // Graph on both sides catches deleted dependencies and newly connected modules.
  const before=graph(base,test),after=graph(head,test);
  return relevantPaths(changed,new Set([...before.reached,...after.reached]),before.uncertain||after.uncertain);
}
function runOriginal(test,cwd,dir) {
  mkdirSync(dir,{recursive:true});
  const env={...process.env};delete env.PLAN_PREVIEW_ONLY;
  if(test.mode==='PLAN_PREVIEW_ONLY=true')env.PLAN_PREVIEW_ONLY='true';
  if(test.screenshotsVariable)env[test.screenshotsVariable]=resolve(dir,'screenshots');
  const path=join(dir,'result.log'),fd=openSync(path,'w');
  let child;
  try {child=spawnSync(process.execPath,[test.script],{cwd,env,stdio:['ignore',fd,fd]});}finally{closeSync(fd);}
  const status={code:child.status,signal:child.signal,error:child.error?.message||null};
  const raw=readFileSync(path,'utf8');
  writeFileSync(join(dir,'status.json'),JSON.stringify(status,null,2)+'\n');
  process.stdout.write(raw);
  console.log('ORIGINAL_RESULT',JSON.stringify({id:test.id,...status}));
  return {status,raw};
}
function readOriginal(dir){
  return {status:JSON.parse(readFileSync(join(dir,'status.json'),'utf8')),raw:readFileSync(join(dir,'result.log'),'utf8')};
}
function reproduce(base,test,dir) {
  const temp=mkdtempSync(join(tmpdir(),'visual-known-base-')),work=join(temp,'checkout');
  mkdirSync(dir,{recursive:true});
  try{
    git('worktree','add','--detach',work,base);
    if(execFileSync('git',['-C',work,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==base)throw Error('Baseline divergente');
    const fd=openSync(join(dir,'npm-ci.log'),'w');let install;
    try{install=spawnSync('npm',['ci'],{cwd:work,stdio:['ignore',fd,fd]});}finally{closeSync(fd);}
    if(install.status!==0)throw Error('npm ci do baseline falhou');
    return runOriginal(test,work,dir);
  }finally{try{git('worktree','remove','--force',work);}finally{rmSync(temp,{recursive:true,force:true});}}
}
function writeReport(name,report){
  mkdirSync(output,{recursive:true});
  writeFileSync(join(output,name+'.json'),JSON.stringify(report,null,2)+'\n');
  const lines=['# '+name,'','SHA base: '+report.base,'SHA candidato: '+report.head,'','Resultado: '+report.verdict,''];
  for(const row of report.cases||[])lines.push('- '+row.id+': '+row.classification+'; saída original '+(row.status?.code??'ausente')+'; evidência '+(row.evidence||'não disponível')+(row.relevant?.length?'; mudanças relevantes: '+row.relevant.join(', '):''));
  for(const [name,result] of Object.entries(report.critical||{}))lines.push('- '+name+': '+result);
  for(const issue of report.blockers||[])lines.push('- BLOQUEIO: '+issue);
  const md=lines.join('\n')+'\n';writeFileSync(join(output,name+'.md'),md);console.log(md);
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
}
function classify(base,head,registry) {
  if(git('rev-parse','HEAD')!==head)throw Error('Checkout divergente');
  git('merge-base','--is-ancestor',base,head);
  const steps=JSON.parse(process.env.QUALITY_STEPS||'{}');
  const critical=Object.fromEntries(criticalSteps.map(id=>[id,steps[id]?.outcome||'missing']));
  const blockers=Object.entries(critical).filter(([,v])=>v!=='success').map(([id,v])=>'critical '+id+': '+v);
  const changed=git('diff','--name-only','--no-renames','-z',base,head).split('\0').filter(Boolean);
  const rows=[];
  for(const test of registry.cases){
    const row={id:test.id,baselineJob:test.baselineJob,baselineRun:test.baselineRun,classification:'unknown',relevant:[]};
    try{
      const candidate=readOriginal(join(output,'candidate',test.id));row.status=candidate.status;
      const outcome=steps['known_'+test.id.replaceAll('-','_')]?.outcome;
      row.classification=classifyResult(test,candidate.status,candidate.raw,outcome);
      if(row.classification==='preexisting'){
        row.relevant=getChanges(base,head,test,changed);
        if(row.relevant.length){
          const result=reproduce(base,test,join(output,'baseline',test.id));
          row.baselineStatus=result.status;
          row.classification=classifyResult(test,candidate.status,candidate.raw,outcome,row.relevant,result);
          row.evidence='reproduction '+base;
        }else row.evidence='Emenda 10 — job '+test.baselineJob;
      }
    }catch(error){row.classification='unknown';row.error=String(error.message);}
    if(!['passed','preexisting'].includes(row.classification))blockers.push(test.id+': '+row.classification);
    rows.push(row);
  }
  const verdict=blockers.length?'blocked':'accepted';
  const count=rows.filter(r=>r.classification==='preexisting').length;
  writeReport('quality-classification',{base,head,verdict,critical,cases:rows,blockers});
  if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,'verdict='+verdict+'\nknown_count='+count+'\n');
  return blockers.length?1:0;
}
export function consolidate(needs) {
  const blockers=[],critical={};
  for(const job of criticalJobs){critical[job]=needs[job]?.result||'missing';if(critical[job]!=='success')blockers.push(job+': '+critical[job]);}
  const q=needs.quality,number=q?.outputs?.known_count;
  const count=/^[0-5]$/.test(number||'')?Number(number):null;
  critical.quality=q?.result||'missing';
  if(q?.outputs?.verdict!=='accepted'||q?.outputs?.classification_artifact!=='success'||count===null||q.result!==(count?'failure':'success'))blockers.push('quality: resultado original, classificação ou evidência inconsistente');
  return {verdict:blockers.length?'blocked':'accepted',critical,knownCount:count,blockers};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const mode=process.argv[2],base=exactSha(process.env.PR_BASE_SHA),head=exactSha(process.env.PR_HEAD_SHA);
    if(mode==='consolidate'){const report=consolidate(JSON.parse(process.env.GATE_RESULTS||'{}'));writeReport('homologacao-consolidada',{base,head,...report});console.log('HOMOLOGATION_RESULT',JSON.stringify(report));process.exitCode=report.blockers.length?1:0;}
    else{
      const registry=readRegistry(base,head);
      if(mode==='run'){const test=registry.cases.find(c=>c.id===process.argv[3]);if(!test)throw Error('Teste não autorizado');const result=runOriginal(test,process.cwd(),join(output,'candidate',test.id));process.exitCode=result.status.code??1;}
      else if(mode==='classify')process.exitCode=classify(base,head,registry);
      else throw Error('Modo desconhecido');
    }
  }catch(error){console.error('HOMOLOGATION_ERROR',error);process.exitCode=1;}
}
