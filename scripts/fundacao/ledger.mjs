import { readFileSync,readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
const [root,ledger,mode='check']=process.argv.slice(2);
const baseline=JSON.parse(readFileSync(ledger,'utf8')).migrations;
const dir=join(root,'supabase/migrations');
const names=readdirSync(dir).filter(x=>x.endsWith('.sql')).sort();
const bad=[], expected=new Map(baseline.map(x=>[x.file,x]));
const hash=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
for(const x of baseline){
 if(!names.includes(x.file)){bad.push('missing historical '+x.file);continue;}
 if(hash(readFileSync(join(dir,x.file)))!==x.blob)bad.push('historical content changed '+x.file);
}
const versions=new Map();
for(const file of names){
 const m=file.match(/^(\d{14})_[a-zA-Z0-9_]+\.sql$/);
 if(!m){bad.push('invalid filename '+file);continue;}
 const list=versions.get(m[1])??[];list.push(file);versions.set(m[1],list);
 if(!expected.has(file)&&m[1]<=baseline.at(-1).remote)bad.push('new migration not after remote baseline '+file);
}
for(const [v,files] of versions)if(files.length>1&&files.some(f=>!expected.has(f)))bad.push('new duplicate '+v);
const legacy=[...versions].filter(([,f])=>f.length>1).map(([v])=>v);
if(bad.length){console.error(bad.join('\n'));process.exit(1);}
if(mode==='order')console.log([...baseline.map(x=>x.file),...names.filter(x=>!expected.has(x))].join('\n'));
else {console.log(JSON.stringify({historical:baseline.length,new:names.length-baseline.length,legacyDuplicateVersions:legacy,status:'candidate; historical duplicates remain unresolved'}));if(legacy.length)process.exitCode=1;}
