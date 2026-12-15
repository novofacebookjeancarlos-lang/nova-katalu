import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gitInventory, metrics, keys } from './visual-legacy-inventory.mjs';
import {partition,verifyPartition} from './visual-foundation-partition.mjs';
import {foundationPaths} from './visual-foundation-scope.mjs';
export const ANCHOR = '7123272b2706021acb7d49f4c31d2db0623b77c0';
export const HISTORICAL = '464fd5384513aebce08e84f2806fac30ba71106f';
export const REFERENCE_PATH = 'config/visual-legacy-baseline.json';
const historicalValues = [92,547202,3998,3674,1701,115,20,45,141,60,1,2];
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:128*1024*1024}).trimEnd();
const positive = file => keys.some(k => (file?.metrics?.[k]||0)>0);
const equalKeys = (obj,expected)=>obj&&typeof obj==='object'&&Object.keys(obj).sort().join('\0')===[...expected].sort().join('\0');

export function validateReference(reference,anchor) {
  const issues=[];
  if(reference.schemaVersion!==1||reference.anchorSha!==ANCHOR||reference.historicalSha!==HISTORICAL)issues.push('anchor or schema changed');
  if(!Array.isArray(reference.approvedNewSystemPaths)||reference.approvedNewSystemPaths.length)issues.push('unauthorized design-system exclusion');
  if(!equalKeys(reference.metrics,metrics))issues.push('metric schema changed');
  if(!equalKeys(reference.historical,metrics))issues.push('historical metric schema changed');
  for(const [i,k] of metrics.entries()){
    if(reference.metrics?.[k]!==anchor.total[k])issues.push('reference '+k+' must equal immutable anchor '+anchor.total[k]);
    if(reference.historical?.[k]!==historicalValues[i])issues.push('historical '+k+' changed');
  }
  return issues;
}
export function compareInventories(base,candidate,moves=[]) {
  const violations=[],reductions=[];
  const compare=(scope,path,old,now)=>{
    for(const key of keys){const before=old?.[key]||0,after=now?.[key]||0;
      if(after>before)violations.push({scope,path,key,before,after});
      if(after<before)reductions.push({scope,path,key,before,after});
    }
  };
  compare('total','all',base.total,candidate.total);
  for(const name of [...new Set([...Object.keys(base.categories),...Object.keys(candidate.categories)])].sort())compare('category',name,base.categories[name],candidate.categories[name]);
  for(const path of [...new Set([...Object.keys(base.files),...Object.keys(candidate.files)])].sort()){
    const old=base.files[path],now=candidate.files[path];
    compare('file',path,old?.metrics,now?.metrics);
    if(now&&!old&&positive(now))violations.push({scope:'file',path,key:'newLegacyFile'});
    if(now&&(now.mode==='120000'||now.mode==='160000')&&old?.blob!==now.blob)violations.push({scope:'file',path,key:'newLinkOrSubmodule'});
  }
  const debtByBlob=new Map();
  for(const [path,file] of Object.entries(base.files))if(positive(file)){const owners=debtByBlob.get(file.blob)||[];owners.push(path);debtByBlob.set(file.blob,owners);}
  for(const [path,file] of Object.entries(candidate.files))if(base.files[path]?.blob!==file.blob&&debtByBlob.has(file.blob)){
    for(const source of debtByBlob.get(file.blob))if(source!==path)violations.push({scope:'move',path,key:'legacyBlobRelocation',source});
  }
  for(const {from,to} of moves)if(from!==to&&positive(base.files[from]))violations.push({scope:'move',path:to,key:'legacyRenameOrCopy',source:from});
  return {violations,reductions};
}
export function readMoves(base,head){
  const records=git('diff','--name-status','-z','--find-renames=25%',base,head).split('\0').filter(Boolean),moves=[];
  for(let i=0;i<records.length;){const status=records[i++],from=records[i++];if(/^[RC]/.test(status))moves.push({from,to:records[i++]});}
  return moves;
}
function dependencies(ref){
  const manifest=JSON.parse(git('show',ref+':package.json')),lock=JSON.parse(git('show',ref+':package-lock.json'));
  const entries=Object.entries(lock.packages||{});
  const select=name=>/^(?:tailwindcss|@tailwindcss\/|@fontsource(?:-variable)?\/|@radix-ui\/|lucide-react$|motion$|lightningcss(?:-|$)|vite$|@lovable\.dev\/vite-tanstack-config$|@tanstack\/react-table$)/.test(name);
  return entries.filter(([path])=>path&&select(path.split('node_modules/').at(-1))).map(([path,pkg])=>{
    const name=path.split('node_modules/').at(-1);
    const consumers=entries.filter(([,p])=>['dependencies','optionalDependencies','peerDependencies'].some(k=>Object.hasOwn(p[k]||{},name))).map(([p])=>p||'(root)');
    const tailwind=/^(?:tailwindcss$|@tailwindcss\/)/.test(name);
    return {name,path,version:pkg.version||null,direct:Object.hasOwn(manifest.dependencies||{},name)||Object.hasOwn(manifest.devDependencies||{},name),consumers,classification:tailwind?'candidate-F7-verify-exclusive-consumers':'preserve-until-approved-replacement'};
  });
}
function markdown(report){
  const lines=['# Catraca de legado visual — F1-1','', 'Base: '+report.baseSha,'Candidato: '+report.headSha,'Âncora imutável: '+ANCHOR,'','## Métricas do legado (sistema novo medido separadamente)','', '| Métrica | Fase 0 informada | Fase 0 recalculada | Âncora publicada | Base PR | Candidato | Delta PR |','|---|---:|---:|---:|---:|---:|---:|'];
  for(const k of metrics)lines.push('| '+k+' | '+report.reference.historical[k]+' | '+report.historicalTotals[k]+' | '+report.anchorTotals[k]+' | '+report.baseTotals[k]+' | '+report.candidate.total[k]+' | '+(report.candidate.total[k]-report.baseTotals[k])+' |');
  lines.push('','## Métricas por categoria','', '| Categoria | CSS | Bytes CSS | Literais | Inline |','|---|---:|---:|---:|---:|');
  for(const [name,m] of Object.entries(report.candidate.categories))lines.push('| '+name+' | '+m.cssFiles+' | '+m.cssBytes+' | '+m.visualLiterals+' | '+m.inlineStyles+' |');
  lines.push('','## Sistema novo (inventário separado, não oculto)','');for(const k of metrics)lines.push('- '+k+': '+report.candidate.newTotals[k]);
  lines.push('','## Resultado', '', 'Violações: '+report.violations.length+'; reduções registradas (total, categoria e arquivo): '+report.reductions.length+'.','');
  for(const v of report.violations)lines.push('- '+v.scope+' / '+v.path+' / '+v.key+(v.before===undefined?'':' '+v.before+' → '+v.after)+(v.source?' (origem '+v.source+')':''));
  lines.push('','O JSON contém o inventário por arquivo, detalhes dos seletores/tokens/imports, candidatos a classes dinâmicas, dependências e redução por métrica. Nenhuma exclusão é autorizada por este inventário.');
  return lines.join('\n')+'\n';
}
export function run(base,head,out){
  mkdirSync(out,{recursive:true});
  try{
    if(![base,head].every(s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s)))throw Error('Use os SHAs completos do evento PR');
    if(git('rev-parse','HEAD')!==head)throw Error('Checkout não corresponde ao candidato');
    git('merge-base','--is-ancestor',ANCHOR,base);git('merge-base','--is-ancestor',base,head);
    const refText=git('show',head+':'+REFERENCE_PATH),reference=JSON.parse(refText);
    const anchor=gitInventory(ANCHOR,reference.documentInventory||{});
    const historical=gitInventory(HISTORICAL,reference.documentInventory||{});
    const previousRaw=base===ANCHOR?anchor:gitInventory(base,reference.documentInventory||{});
    const candidateRaw=gitInventory(head,reference.documentInventory||{});
    const moves=readMoves(base,head);
    const policy=verifyPartition(head,anchor,previousRaw,candidateRaw,moves);
    const previous=partition(previousRaw),candidate=partition(candidateRaw);
    const result=compareInventories(previous,candidate,moves);
    const violations=[...validateReference(reference,anchor).map(key=>({scope:'reference',path:REFERENCE_PATH,key})),...result.violations,...policy.errors.map(key=>({scope:'new-system-policy',path:'src/ui',key}))];
    if(base!==ANCHOR&&git('show',base+':'+REFERENCE_PATH)!==refText)violations.push({scope:'reference',path:REFERENCE_PATH,key:'versioned reference modified'});
    // Check immutable anchor as well as previous main: no recovery of previously removed debt.
    for(const v of compareInventories(anchor,candidate).violations.filter(v=>v.scope==='total'||v.scope==='category'))violations.push({...v,scope:'anchor-'+v.scope});
    const report={schemaVersion:1,baseSha:base,headSha:head,reference,anchorTotals:anchor.total,historicalTotals:historical.total,baseTotals:previous.total,baseCategories:previous.categories,baseFiles:Object.fromEntries(Object.entries(previous.files).filter(([,f])=>positive(f)).map(([p,f])=>[p,{category:f.category,blob:f.blob,metrics:f.metrics}])),candidate,completeInventory:candidateRaw,foundationPolicy:policy.policy,dependencies:dependencies(head),violations,reductions:result.reductions};
    writeFileSync(join(out,'legacy-inventory.json'),JSON.stringify(report,null,2)+'\n');writeFileSync(join(out,'legacy-inventory.md'),markdown(report));
    console.log('LEGACY_RATCHET',JSON.stringify({base,head,anchor:anchor.total,historical:historical.total,candidate:candidate.total,newSystem:candidate.newTotals,violations:violations.length,reductions:result.reductions.length}));
    for(const v of violations)console.error('LEGACY_REGRESSION',JSON.stringify(v));
    return violations.length?1:0;
  }catch(error){
    const message=String(error.message);writeFileSync(join(out,'legacy-inventory.json'),JSON.stringify({base,head,status:'error',error:message},null,2)+'\n');writeFileSync(join(out,'legacy-inventory.md'),'# Catraca de legado — erro de medição\n\n'+message+'\n');console.error('LEGACY_RATCHET_ERROR',message);return 2;
  }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const args=process.argv.slice(2);const value=k=>args[args.indexOf(k)+1];
  if(!['--base','--head','--out'].every(k=>args.includes(k)))throw Error('Uso: --base SHA --head SHA --out DIRETORIO');
  process.exitCode=run(value('--base'),value('--head'),value('--out'));
}
