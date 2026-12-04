import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import {execFileSync,spawnSync} from "node:child_process";
const root=process.argv[2]??"release-proof";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
function only(name){
 const found=[];
 function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())walk(p);else if(e.isFile()&&e.name===name)found.push(p);}}
 walk(root);assert.equal(found.length,1,"missing or ambiguous gate proof: "+name);return found[0];
}
const proof=JSON.parse(fs.readFileSync(only("eva-candidate-proof.json"),"utf8"));
assert.equal(proof.tree,git("rev-parse","HEAD^{tree}"));
assert.equal(proof.manifestBlob,git("hash-object","scripts/fundacao/release-candidate.json"));
const dsn=process.env.NOVA_KATALU_SCHEMA_READONLY_DSN;
assert(dsn,"read-only schema credential required; do not deploy");
let url;
try{url=new URL(dsn)}catch{throw Error("Invalid read-only DSN format");}
assert(["postgres:","postgresql:"].includes(url.protocol)&&url.hostname==="db.kzimrbknxnmczssirguu.supabase.co"&&url.pathname==="/postgres"&&url.searchParams.get("sslmode")==="verify-full"&&[...url.searchParams.keys()].every(x=>x==="sslmode"),"invalid official read-only DB connection");
assert(url.username&&url.password&&!url.hash,"invalid read-only DSN");
const env={...process.env,PGDATABASE:dsn,PGOPTIONS:"-c default_transaction_read_only=on -c statement_timeout=30000 -c search_path=pg_catalog"};
delete env.NOVA_KATALU_SCHEMA_READONLY_DSN;
function query(sql){
 const r=spawnSync("psql",["-X","-qAt","-F","|","-v","ON_ERROR_STOP=1"],{input:sql,encoding:"utf8",env,maxBuffer:16*1024*1024,timeout:45000});
 assert.equal(r.status,0,"read-only schema query failed; inspect credential/network privately");return r.stdout.trim();
}
const pack=JSON.parse(fs.readFileSync("docs/fundacao/eva/release-m09-migrations/manifest.json","utf8"));
assert.equal(pack.entries.length,19);
const versions=pack.entries.map(x=>{assert.match(x.version,/^\d{14}$/);return x.version;});
const snapshot=query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\nSELECT version FROM supabase_migrations.schema_migrations WHERE version IN ("+versions.map(v=>"'"+v+"'").join(",")+") ORDER BY version;\nSELECT 'M09_SCHEMA_BOUNDARY';\n"+fs.readFileSync("scripts/fundacao/m09-installed-schema.sql","utf8")+"\nSELECT 'M09_PRIVILEGED_BOUNDARY';\n"+fs.readFileSync("scripts/fundacao/m09-privileged-inventory.sql","utf8")+"\nCOMMIT;");
const [installed,metadata,...extra]=snapshot.split("\nM09_SCHEMA_BOUNDARY\n");
assert.equal(extra.length,0);
assert(metadata,"missing installed metadata");
const [actual,privileged,...unexpected]=metadata.split("\nM09_PRIVILEGED_BOUNDARY\n");
assert.equal(unexpected.length,0);
assert(privileged,"missing installed privileged metadata");
assert.deepEqual(installed.split("\n"),versions,"M09 migration ledger incomplete");
const expected=fs.readFileSync(only("eva-m09-schema.tsv"),"utf8").trim();
assert(expected.length>100&&actual===expected,"installed schema differs from homologated M09 catalog; release blocked");
const expectedPrivileged=fs.readFileSync(only("eva-m09-privileged.tsv"),"utf8").trim();
assert(expectedPrivileged.length>100&&privileged===expectedPrivileged,"installed privileged owners, signatures, settings or grants differ from homologated M09; release blocked");
console.log("M09 installed schema PASS: 19 ledger versions and exact homologated metadata, privileged ownership and ACL fingerprints");
