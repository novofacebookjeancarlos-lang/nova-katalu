import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,lstatSync,writeFileSync} from 'node:fs';
import {join,relative,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const mode=process.argv[2];
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
if(!/^[a-f0-9]{40}$/.test(sha))throw Error('invalid SHA');
const ledger=readFileSync('docs/fundacao/eva/canonical-ledger.json');
const migrationNames=readdirSync('supabase/migrations').filter(x=>x.endsWith('.sql')).sort();
const schemaHash=createHash('sha256').update(ledger);
for(const file of migrationNames){schemaHash.update(file).update('\0').update(readFileSync(join('supabase/migrations',file))).update('\0');}
const contract='katalu-schema-'+schemaHash.digest('hex').slice(0,16);
if(mode==='env'){
 const releaseId=(process.env.GITHUB_RUN_ID??'0')+'-'+(process.env.GITHUB_RUN_ATTEMPT??'1');
 const builtAt=new Date().toISOString().replace(/\.\d{3}Z$/,'Z');
 if(!/^\d{1,20}-\d{1,8}$/.test(releaseId))throw Error('invalid release id');
 const env={VITE_KATALU_BUILD_SHA:sha,VITE_KATALU_RELEASE_ID:releaseId,VITE_KATALU_BUILT_AT:builtAt,VITE_KATALU_ARTIFACT_VERSION:sha.slice(0,12),VITE_KATALU_SCHEMA_CONTRACT:contract};
 if(!process.env.GITHUB_ENV)throw Error('GITHUB_ENV required');
 writeFileSync(process.env.GITHUB_ENV,Object.entries(env).map(([k,v])=>k+'='+v+'\n').join(''),{flag:'a'});
 console.log(JSON.stringify(env));
}else if(mode==='artifact'){
 const root=resolve('.output');
 const hash=createHash('sha256');let files=0;
 function walk(dir){for(const name of readdirSync(dir).sort()){const p=join(dir,name),st=lstatSync(p);if(st.isSymbolicLink())throw Error('artifact symlink');if(st.isDirectory())walk(p);else if(st.isFile()){hash.update(relative(root,p)).update('\0').update(String(st.size)).update('\0').update(readFileSync(p));files++;}}}
 walk(root);if(!files)throw Error('empty artifact');
 const manifest={gitSha:sha,releaseId:process.env.VITE_KATALU_RELEASE_ID,builtAt:process.env.VITE_KATALU_BUILT_AT,schemaContract:contract,files,artifactSha256:hash.digest('hex')};
 console.log(JSON.stringify(manifest)); // no artifact bytes, no environment dump
}else throw Error('expected env or artifact');
