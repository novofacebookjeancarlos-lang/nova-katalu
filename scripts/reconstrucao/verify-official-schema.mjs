// Operator read-only preflight/postflight. No migration, data export, or provider call.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {schemaConnectionEnv,validateSchemaCA,schemaSessionStart} from '../fundacao/schema-connection.mjs';
const [mode,root]=process.argv.slice(2);
assert(['preflight','postflight'].includes(mode)&&root,'usage: node scripts/reconstrucao/verify-official-schema.mjs preflight|postflight <CI proof directory>');
const read=p=>fs.readFileSync(p,'utf8').trim();
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const baseline=JSON.parse(read('docs/reconstrucao/eva/baseline.json'));
const integration=JSON.parse(read('docs/reconstrucao/eva/integration.json'));
const sha=git('rev-parse','HEAD'),tree=git('rev-parse','HEAD^{tree}');
assert.equal(read(path.join(root,'sha')),sha,'proof SHA mismatch');
assert.equal(read(path.join(root,'tree')),tree,'proof tree mismatch');
execFileSync('node',['scripts/reconstrucao/verify.mjs',...(mode==='postflight'?['--final']:[])],{stdio:'ignore'});
assert.equal(baseline.project,'kzimrbknxnmczssirguu');
assert.equal(baseline.remoteVersions.length,107);
const pre=mode==='preflight',prefix=pre?'baseline-':'';
const schemas=read(path.join(root,prefix+'schemas.txt')).split('\n');
assert(schemas.includes('public')&&schemas.every(x=>/^[a-z][a-z0-9_]*$/.test(x)&&!['auth','storage','extensions','eva_isolated','supabase_migrations','vault','net','cron','realtime','graphql','graphql_public','supabase_functions','pg_catalog','information_schema'].includes(x)));
const versions=[...baseline.remoteVersions,...(pre?[]:integration.transition.map(x=>x.file.slice(0,14)))].sort();
assert(versions.every(x=>/^\d{14}$/.test(x))&&new Set(versions).size===versions.length);
const dsn=process.env.NOVA_KATALU_SCHEMA_READONLY_DSN;
assert(dsn,'private read-only metadata credential required');
const ca=validateSchemaCA(process.env.NOVA_KATALU_SCHEMA_CA_PEM);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eva-recon-schema-ca-'));
let output;
try{
 const caPath=path.join(dir,'ca.pem');fs.writeFileSync(caPath,ca,{mode:0o600,flag:'wx'});
 const sql=[schemaSessionStart,"SET LOCAL eva.application_schemas='"+schemas.join(',')+"';",
 "SELECT version FROM supabase_migrations.schema_migrations ORDER BY version;",
 "SELECT 'EVA_SCHEMA_BOUNDARY';",read('scripts/reconstrucao/schema-fingerprint.sql'),
 "SELECT 'EVA_PRIVILEGED_BOUNDARY';",read('scripts/reconstrucao/privileged-inventory.sql'),'COMMIT;'].join('\n');
 const r=spawnSync('psql',['-X','-w','-qAt','-F','|','-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',env:schemaConnectionEnv(dsn,caPath),maxBuffer:32*1024*1024,timeout:60000});
 assert.equal(r.status,0,'read-only official schema query failed; inspect privately');
 output=r.stdout.trim();
}finally{fs.rmSync(dir,{recursive:true,force:true})}
const parts=output.split('\nEVA_SCHEMA_BOUNDARY\n');assert.equal(parts.length,2);
const metadata=parts[1].split('\nEVA_PRIVILEGED_BOUNDARY\n');assert.equal(metadata.length,2);
assert.deepEqual(parts[0].split('\n'),versions,'official ledger differs from expected canonical versions');
const expected=read(path.join(root,prefix+'schema-fingerprint.tsv')),expectedPrivileged=read(path.join(root,prefix+'privileged.tsv'));
assert(expected.length>100&&metadata[0]===expected,'application schema/ACL differs from isolated candidate; block cutover');
assert(expectedPrivileged.length>100&&metadata[1]===expectedPrivileged,'privileged signatures, owner, source or grants differ; block cutover');
console.log(JSON.stringify({mode,sha,tree,project:baseline.project,versions:versions.length,schemas:schemas.length,status:'PASS — metadata only; not deployment authorization'}));
