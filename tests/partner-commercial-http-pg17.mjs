// Isolated PG17 regression for the partners-only commercial API.
import assert from "node:assert/strict";
import {createServer as viteServer} from "vite";
import {database,fixtureTransport,tokenFor,literal as q,actor,shop,session,serviceKey} from "./roberto-http-fixture.mjs";

const sql=database(process.argv[2],"roberto_http");
sql("insert into auth.users(id,email,email_confirmed_at) values("+q(actor)+",'partner-http@example.invalid',now());"+
 "insert into auth.sessions(id,user_id,aal,not_after) values("+q(session)+","+q(actor)+",'aal1',now()+interval '1 hour');"+
 "insert into public.stores(id,owner_id,slug,onboarding_step) values("+q(shop)+","+q(actor)+",'partner-fixture',6);");

Object.assign(process.env,{
 SUPABASE_URL:"https://partner-fixture.invalid",
 VITE_SUPABASE_URL:"https://partner-fixture.invalid",
 SUPABASE_SERVICE_ROLE_KEY:serviceKey,
 VITE_SUPABASE_PUBLISHABLE_KEY:"fixture-public-key"
});
const token=tokenFor(actor,session,"aal1");
const nativeFetch=globalThis.fetch;
globalThis.fetch=fixtureTransport(sql,{canonical:true,environment:"production"}).fetchFixture;
let vite;
try{
 vite=await viteServer({configFile:false,envFile:false,appType:"custom",server:{middlewareMode:true,hmr:false}});
 const api=await vite.ssrLoadModule("/src/features/commercial-core/canonical-api.server.ts");
 const headers={authorization:"Bearer "+token,"content-type":"application/json"};
 for(const view of ["catalog","state"]){
  const r=await api.commercialGet(new Request("http://fixture.local/api/commercial?view="+view,{headers}));
  assert.equal(r.status,404,"merchant plan catalog/state must be unavailable");
 }
 for(const action of ["quote","accept","trial","payBundle","recoverBundle","quoteDetails"]){
  const r=await api.commercialPost(new Request("http://fixture.local/api/commercial",{
   method:"POST",headers,body:JSON.stringify({action,confirmed:true})
  }));
  assert.equal(r.status,404,"merchant sale operation "+action+" must be blocked");
 }
 const identity=await api.commercialPost(new Request("http://fixture.local/api/commercial",{
  method:"POST",headers,body:JSON.stringify({action:"ensureStore",name:""})
 }));
 assert.equal(identity.status,400,"authenticated identity validation remains active");
 assert.equal(sql("select count(*) from public.billing_charges where store_id="+q(shop)),"0");
 console.log("PARTNER HTTP PASS sale routes retired, identity validation retained, no charges");
}finally{
 globalThis.fetch=nativeFetch;
 if(vite)await vite.close();
}
