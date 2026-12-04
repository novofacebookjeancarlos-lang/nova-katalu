import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const git=(...a)=>execFileSync('git',a,{encoding:'utf8'}).trim();
const root='docs/fundacao/eva/m09-overlays';
const rows=JSON.parse(fs.readFileSync(root+'/manifest.json','utf8'));
for(const r of rows){
 assert.match(r.path,/^src\/[a-zA-Z0-9_./-]+\.(?:tsx?|css)$/);
 assert(!r.path.split('/').includes('..'));
 assert.match(r.expected,/^[0-9a-f]{40}$/);
 assert.equal(r.staged,root+'/'+r.path.replaceAll('/','__')+'.txt');
 assert.equal(git('hash-object',r.path),r.expected,'unreviewed source: '+r.path);
}
for(const r of rows){
 fs.copyFileSync(r.staged,r.path);
 git('add','--',r.path);
 git('rm','--',r.staged);
}
git('rm','--',root+'/manifest.json');
