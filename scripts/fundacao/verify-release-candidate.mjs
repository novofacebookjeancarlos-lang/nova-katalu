// Canonical immutable release freeze; compatibility projections may not drift.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const read=path=>JSON.parse(fs.readFileSync(path,'utf8'));
const path='scripts/fundacao/release-candidate.json';
const m=read(path);
assert.equal(m.version,1);
assert.deepEqual(m.agents.map(a=>a.owner),['eva','roberto','adao','felipe']);
assert.deepEqual(read('scripts/fundacao/team-requests.json'),m.agents.slice(1).map(({branch,sha})=>({branch,sha})));
assert.deepEqual(read('scripts/fundacao/sql-candidates.json'),m.proposals);
assert.equal(m.proposals.length,18);
assert.deepEqual(m.proposals.map(p=>p.id),Array.from({length:18},(_,i)=>i+1));
assert.deepEqual(m.proposals.reduce((a,p)=>(a[p.owner]=(a[p.owner]||0)+1,a),{}),{eva:1,roberto:7,adao:4,felipe:6});
assert.equal(m.proposals[17].path,'docs/fundacao/adao/15-commercial-paid-access-first-cycle.candidate.sql');
assert.deepEqual(m.proposals[17].requires,[9,16,17]);
assert.deepEqual(m.phase2.requires,[18]);
const ids=new Set();
for(const a of m.agents){
 assert.match(a.sha,/^[0-9a-f]{40}$/);
 assert.match(a.tree,/^[0-9a-f]{40}$/);
 assert.equal(git('rev-parse',a.sha+'^{tree}'),a.tree);
 execFileSync('git',['merge-base','--is-ancestor',a.sha,a.owner==='eva'?'HEAD':'refs/remotes/origin/'+a.branch]);
}
execFileSync('git',['merge-base','--is-ancestor',m.controllerParent,'HEAD']);
for(const p of [...m.proposals,m.phase2]){
 assert.equal(p.sourceSha,m.agents.find(a=>a.owner===p.owner)?.sha);
 assert.match(p.path,/^docs\/fundacao\/(eva|roberto|adao|felipe)\/[a-zA-Z0-9_.-]+\.sql$/);
 assert.equal(git('rev-parse',p.sourceSha+':'+p.path),p.blob);
 if(p!==m.phase2){assert(!ids.has(p.id));assert(p.requires.every(i=>ids.has(i)));ids.add(p.id);}
 if(process.argv[2]==='integrated')assert.equal(git('hash-object',p.path),p.blob);
}
if(process.argv[2]==='integrated'){
 for(const a of m.agents)execFileSync('git',['merge-base','--is-ancestor',a.sha,'HEAD']);
 const evidence={manifestBlob:git('hash-object',path),tree:git('rev-parse','HEAD^{tree}'),agents:m.agents,proposals:m.proposals,phase2:m.phase2};
 fs.writeFileSync(process.env.RUNNER_TEMP+'/eva-candidate-proof.json',JSON.stringify(evidence,null,2)+'\n');
 console.log(JSON.stringify(evidence));
}
