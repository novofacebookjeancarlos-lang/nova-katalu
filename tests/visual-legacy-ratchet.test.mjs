import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { inventory, inspect, hash, metrics, gitInventory } from '../scripts/visual-legacy-inventory.mjs';
import { compareInventories, validateReference, readMoves, ANCHOR, HISTORICAL } from '../scripts/check-visual-legacy-ratchet.mjs';
const css='src/old.css',tsx='src/old.tsx';
const baseFiles={[css]:'.vt-card { color:var(--vt-ink);padding:8px }\n.vt-other{color:var(--vt-ink)}',[tsx]:'export const Card=()=> <div className="vt-card"/>;'};
const snapshot=files=>inventory(Object.fromEntries(Object.entries(files).map(([p,s])=>[p,{mode:'100644',type:'blob',blob:hash(s)}])),p=>files[p]);
const base=snapshot(baseFiles);
const diff=(files,moves=[])=>compareInventories(base,snapshot(files),moves);
function rejects(name,key,mutate){test(name,()=>{const result=diff(mutate({...baseFiles}));assert(result.violations.some(v=>v.key===key),JSON.stringify(result.violations));});}
rejects('new legacy CSS even under docs','newLegacyFile',f=>({...f,'docs/hidden.css':'.vt-new{}'}));
rejects('new important','important',f=>({...f,[css]:f[css].replace('8px','8px !important')}));
rejects('new ID selector','idSelectors',f=>({...f,[css]:f[css].replace('.vt-card','#card')}));
rejects('new max-width query','maxWidth',f=>({...f,[css]:'@media(max-width:480px){'+f[css]+'}'}));
rejects('new literal value even in var fallback','visualLiterals',f=>({...f,[css]:f[css].replace('var(--vt-ink)','var(--vt-ink, #ffffff)')}));
rejects('new unlayered style rule','unlayeredRules',f=>({...f,[css]:f[css]+'.vt-extra{}'}));
rejects('new JSX direct visual style','inlineStyles',f=>({...f,[tsx]:f[tsx].replace('/>','style={{padding:16}}/>')}));
rejects('new prohibited DOM structural dependency','structuralSelectors',f=>({...f,[css]:f[css].replace('.vt-card','.vt-card > div > span')}));
rejects('new legacy stylesheet disguised as SCSS','otherStylesheets',f=>({...f,'src/disguised.scss':'.vt-card{}'}));
rejects('new inline CSS-in-JS style block','embeddedStyles',f=>({...f,[tsx]:f[tsx]+'export const Style=()=> <style>{".x{color:red}"}</style>;'}));
test('inflating versioned reference or excluding paths is rejected',()=>{
  const historical=Object.fromEntries(metrics.map((k,i)=>[k,[92,547202,3998,3674,1701,115,20,45,141,60,1,2][i]]));
  const r={schemaVersion:1,anchorSha:ANCHOR,historicalSha:HISTORICAL,approvedNewSystemPaths:[],historical,metrics:Object.fromEntries(metrics.map(k=>[k,base.total[k]]))};
  assert.deepEqual(validateReference(r,base),[]);
  assert(validateReference({...r,metrics:{...r.metrics,important:r.metrics.important+1}},base).some(x=>x.includes('important')));
  assert(validateReference({...r,approvedNewSystemPaths:['src/']},base).some(x=>x.includes('exclusion')));
});
test('exact rename to non-source extension is blocked',()=>{const f={...baseFiles,'docs/hidden.md':baseFiles[css]};delete f[css];assert(diff(f).violations.some(v=>v.key==='legacyBlobRelocation'));});
test('edited rename to uncounted extension is blocked by Git rename evidence',()=>{const f={...baseFiles,'docs/hidden.md':baseFiles[css]+'\n/* moved */'};delete f[css];assert(diff(f,[{from:css,to:'docs/hidden.md'}]).violations.some(v=>v.key==='legacyRenameOrCopy'));});
test('moving to future design system is not an exclusion',()=>{const f={...baseFiles,'src/ui/tokens.css':baseFiles[css]};delete f[css];assert(diff(f).violations.some(v=>v.key==='legacyBlobRelocation'));assert.equal(snapshot(f).categories['new-system-pending'].cssFiles,1);});
test('a reduction in another file cannot mask an increase',()=>{const f={...baseFiles,[css]:'.vt-card{color:var(--vt-ink)}','src/new.css':'.x{}'};assert(diff(f).violations.some(v=>v.path==='src/new.css'&&v.key==='cssFiles'));});
test('different metric cannot be traded off',()=>{const f={...baseFiles,[css]:'.vt-card{color:var(--vt-ink)!important}'};assert(diff(f).violations.some(v=>v.key==='important'));});
test('legitimate reduction accepted and recorded',()=>{const result=diff({...baseFiles,[css]:'.vt-card{color:var(--vt-ink)}'});assert.deepEqual(result.violations,[]);assert(result.reductions.some(v=>v.key==='unlayeredRules'));});
test('removed debt cannot be recovered in next PR',()=>{const reduced=snapshot({...baseFiles,[css]:'.vt-card{color:var(--vt-ink)}'});assert(compareInventories(reduced,base).violations.some(v=>v.key==='unlayeredRules'));});
test('comments and attribute values are not ID selectors',()=>{assert.equal(inspect('src/test.css','/* #id !important */ .x[href="#id"]{color:var(--vt-ink)}').metrics.idSelectors,0);});
test('separate public layout category and fixture debt',()=>{const s=snapshot({'src/features/storefront/layouts/classico/x.css':'.cl-x{}','tests/fixtures/x.css':'.x{}'});assert.equal(s.categories['public-classico'].cssFiles,1);assert.equal(s.categories.fixtures.cssFiles,1);assert.equal(s.total.cssFiles,2);});
test('inventory stable under file insertion order',()=>{assert.deepEqual(snapshot(baseFiles),snapshot(Object.fromEntries(Object.entries(baseFiles).reverse())));});
test('real Git history: edited rename outside visual extensions is rejected',()=>{
  const dir=mkdtempSync(join(tmpdir(),'visual-ratchet-')),cwd=process.cwd();
  try{
    process.chdir(dir);
    const git=(...args)=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
    git('init','-q');mkdirSync('src');mkdirSync('docs');
    const content=Array.from({length:12},(_,i)=>'.vt-item-'+i+'{padding:8px;color:var(--vt-ink)}').join('\n')+'\n';
    writeFileSync(css,content);git('add','.');git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','baseline');const before=git('rev-parse','HEAD');
    renameSync(css,'docs/hidden.md');writeFileSync('docs/hidden.md',content.replace('8px','9px'));git('add','-A');git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','relocate');const after=git('rev-parse','HEAD');
    const moves=readMoves(before,after);
    assert(moves.some(m=>m.from===css&&m.to==='docs/hidden.md'));
    assert(compareInventories(gitInventory(before),gitInventory(after),moves).violations.some(v=>v.key==='legacyRenameOrCopy'));
  }finally{process.chdir(cwd);rmSync(dir,{recursive:true,force:true});}
});
