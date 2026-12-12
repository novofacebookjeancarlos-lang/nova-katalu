import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";

const project="kzimrbknxnmczssirguu";
const role="nova_katalu_schema_readonly";
const directHost="db."+project+".supabase.co";
const sessionPooler=/^aws-[0-9]+-us-west-2\.pooler\.supabase\.com$/;

// Only the official project's dedicated metadata reader, not postgres or service_role.
// The shared pooler routes by the exact role.project suffix.
export function parseSchemaConnection(dsn){
 let url;
 try{url=new URL(dsn)}catch{throw Error("Invalid read-only DSN format");}
 const direct=url.hostname===directHost;
 const pooler=sessionPooler.test(url.hostname);
 assert(["postgres:","postgresql:"].includes(url.protocol)&&(direct||pooler)&&
   (url.port===""||url.port==="5432")&&url.pathname==="/postgres"&&
   url.searchParams.getAll("sslmode").length===1&&url.searchParams.get("sslmode")==="verify-full"&&
   [...url.searchParams.keys()].every(key=>key==="sslmode")&&!url.hash,
   "invalid official read-only DB connection");
 let user,password;
 try{user=decodeURIComponent(url.username);password=decodeURIComponent(url.password)}
 catch{throw Error("Invalid read-only credential encoding");}
 assert(user===(direct?role:role+"."+project)&&password&&!/[\x00\r\n]/.test(password),
   "invalid official read-only DB role or credential");
 return {host:url.hostname,user,password};
}
export function schemaConnectionEnv(dsn,caPath,base=process.env){
 const c=parseSchemaConnection(dsn);
 // Never inherit libpq routing overrides, service definitions, startup options or TLS settings.
 const env=Object.fromEntries(Object.entries(base).filter(([key])=>!key.startsWith("PG")&&!key.startsWith("NOVA_KATALU_SCHEMA_")));
 return {...env,PGHOST:c.host,PGPORT:"5432",PGDATABASE:"postgres",PGUSER:c.user,PGPASSWORD:c.password,
   PGSSLMODE:"verify-full",PGSSLROOTCERT:caPath,PGGSSENCMODE:"disable",PGCONNECT_TIMEOUT:"15"};
}
export function validateSchemaCA(pem){
 assert(typeof pem==="string"&&pem.length<131072,"official Supabase CA required");
 const certs=pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g);
 assert(certs?.length&&certs.every(cert=>new X509Certificate(cert).ca),"invalid Supabase CA");
 return certs.join("\n")+"\n";
}
// SET LOCAL, not PGOPTIONS: Supavisor need not support arbitrary startup options.
export const schemaSessionStart=`BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout='30s';
SET LOCAL search_path=pg_catalog;
DO $verify$
BEGIN
 IF current_database()<>'postgres' OR session_user<>'${role}' OR current_user<>'${role}'
 OR current_setting('transaction_read_only')<>'on'
 OR EXISTS (SELECT 1 FROM pg_roles WHERE rolname=session_user AND
   (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls))
 OR EXISTS (SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=session_user))
 THEN RAISE EXCEPTION 'invalid metadata reader session'; END IF;
END $verify$;`;
