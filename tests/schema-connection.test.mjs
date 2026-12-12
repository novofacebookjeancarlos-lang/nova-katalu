import {test} from "node:test";
import assert from "node:assert/strict";
import {parseSchemaConnection,schemaConnectionEnv,schemaSessionStart,validateSchemaCA} from "../scripts/fundacao/schema-connection.mjs";
const project="kzimrbknxnmczssirguu",role="nova_katalu_schema_readonly",host="aws-0-us-west-2.pooler.supabase.com";
const pooler=`postgresql://${role}.${project}:synthetic%40password@${host}:5432/postgres?sslmode=verify-full`;
test("official direct and session pooler use a dedicated project-bound reader",()=>{
 assert.deepEqual(parseSchemaConnection(pooler),{host,user:role+"."+project,password:"synthetic@password"});
 assert.equal(parseSchemaConnection(`postgres://${role}:test@db.${project}.supabase.co/postgres?sslmode=verify-full`).user,role);
});
test("reject cross-project, transaction pooler, alternate role and libpq overrides",()=>{
 for(const bad of [pooler.replace(project,"otherproject"),pooler.replace("5432","6543"),pooler.replace("us-west-2","eu-central-1"),pooler.replace(role,"postgres"),pooler.replace(host,"example.invalid"),pooler.replace("verify-full","require"),pooler+"&sslmode=disable",pooler+"&hostaddr=127.0.0.1",pooler+"&sslrootcert=/tmp/ca",pooler.replace("/postgres?","/other?"),pooler+"#fragment"])
  assert.throws(()=>parseSchemaConnection(bad));
});
test("libpq configuration cannot override TLS, project or startup role",()=>{
 const env=schemaConnectionEnv(pooler,"/private/ca.pem",{PATH:"/usr/bin",PGHOSTADDR:"127.0.0.1",PGSERVICE:"other",PGOPTIONS:"-c role=postgres",PGSSLMODE:"disable",PGSSLROOTCERT:"/fake",NOVA_KATALU_SCHEMA_READONLY_DSN:pooler});
 assert.equal(env.PGSSLMODE,"verify-full");
 assert.equal(env.PGSSLROOTCERT,"/private/ca.pem");
 assert.equal(env.PGHOST,host);
 assert.equal(env.PGPORT,"5432");
 assert.equal(env.PGGSSENCMODE,"disable");
 for(const key of ["PGHOSTADDR","PGSERVICE","PGOPTIONS","NOVA_KATALU_SCHEMA_READONLY_DSN"])assert.equal(env[key],undefined);
 assert.match(schemaSessionStart,/REPEATABLE READ READ ONLY/);
 assert.match(schemaSessionStart,/SET LOCAL statement_timeout/);
 assert.match(schemaSessionStart,/session_user<>'nova_katalu_schema_readonly'/);
 assert.throws(()=>validateSchemaCA("invalid"));
});
