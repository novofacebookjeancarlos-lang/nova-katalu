import {readFileSync} from 'node:fs';
const [local,reference]=process.argv.slice(2);
const expected=JSON.parse(readFileSync(reference,'utf8')).rows;
const actual=readFileSync(local,'utf8').trim().split('\n').filter(Boolean).map(l=>{const [kind,schema,count,fingerprint]=l.split('|');return {kind,schema,count:Number(count),fingerprint};});
const key=x=>x.kind+'/'+x.schema;
const e=new Map(expected.map(x=>[key(x),x])),a=new Map(actual.map(x=>[key(x),x]));
const changes=[];
for(const k of new Set([...e.keys(),...a.keys()])){const x=e.get(k),y=a.get(k);if(!x||!y||x.count!==y.count||x.fingerprint!==y.fingerprint)changes.push({category:k,official:x?.count??0,local:y?.count??0,reason:!x?'local-only':!y?'official-only':'count or fingerprint differs'});}
console.log(JSON.stringify({matched:expected.length-changes.filter(x=>e.has(x.category)).length,changes},null,2));
if(changes.length)process.exitCode=1;
