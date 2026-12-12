import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const root='supabase/migrations';
const manifestRoot='docs/fundacao/eva/release-m09-migrations';
const m=JSON.parse(fs.readFileSync('scripts/fundacao/release-candidate.json','utf8'));
const pack=JSON.parse(fs.readFileSync(manifestRoot+'/manifest.json','utf8'));
const expected=[...m.proposals,{...m.phase2,id:19}];
assert.equal(pack.status,'CANDIDATE_ONLY_NOT_AUTHORIZED_FOR_PRODUCTION');
assert.equal(pack.entries.length,19);
const versions=new Set(fs.readdirSync(root).filter(f=>!/^\d{14}_m09_/.test(f)).map(f=>f.split('_')[0]));
const ids=new Set();
for(const [i,p] of pack.entries.entries()){
 const e=expected[i];
 assert.equal(p.id,e.id);assert.equal(p.source,e.path);assert.equal(p.blob,e.blob);
 assert.equal(p.sourceSha,e.sourceSha);assert.deepEqual(p.requires,e.requires);
 assert.match(p.version,/^\d{14}$/);assert(p.version>'20261204190000');assert(!versions.has(p.version));
 assert.match(p.file,/^\d{14}_m09_(eva|roberto|adao|felipe)_\d{2}\.sql$/);
 assert(p.file.startsWith(p.version+'_'));assert(p.requires.every(x=>ids.has(x)));
 for(const path of [p.source,root+'/'+p.file]){
  assert.equal(execFileSync('git',['hash-object',path],{encoding:'utf8'}).trim(),p.blob);
 }
 ids.add(p.id);versions.add(p.version);
 if(process.argv[2]==='install-order'&&p.id!==19)console.log(root+'/'+p.file+' '+p.blob);
 if(process.argv[2]==='phase2'&&p.id===19)console.log(root+'/'+p.file);
}
assert.deepEqual(fs.readdirSync(root).filter(x=>/^\d{14}_m09_.*\.sql$/.test(x)).sort(),pack.entries.map(x=>x.file).sort());

assert.equal(fs.readdirSync(manifestRoot).filter(x=>x.endsWith('.sql')).length,0,'staged SQL copies must not survive');


const followup=pack.releaseFollowup;
assert.equal(followup.version,"20261204200019");
assert.equal(followup.file,"20261204200019_release_gate_asaas_production.sql");
assert.equal(execFileSync("git",["hash-object",root+"/"+followup.file],{encoding:"utf8"}).trim(),followup.blob);
if(process.argv[2]==="release-followup")console.log(root+"/"+followup.file);
