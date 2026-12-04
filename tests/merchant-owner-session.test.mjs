import test from "node:test";
import assert from "node:assert/strict";
import {verifyMerchantIdentity,verifyMerchantOwner,merchantSessionActive} from "../src/features/security-foundation/merchant-owner-session.server.ts";
import {integrationInput} from "../src/features/commerce/integration-input.server.ts";
import {sealOAuthAttempt,unsealOAuthAttempt} from "../src/features/commerce/oauth-attempt.server.ts";
const actor="10000000-0000-4000-8000-000000000001",shop="20000000-0000-4000-8000-000000000001",sessionId="60000000-0000-4000-8000-000000000001";
const jwt=(claims)=>"e30."+Buffer.from(JSON.stringify(claims)).toString("base64url")+".test";
const token=jwt({sub:actor,session_id:sessionId,exp:Math.floor(Date.now()/1000)+60});
test("live owner checks cannot be bypassed by a verified JWT alone",async()=>{
 let active=true,owned=true;
 const db={auth:{getUser:async()=>({data:{user:{id:actor,email_confirmed_at:"2026-12-04"}},error:null})},rpc:async(name,args)=>{assert.equal(name,"storefront_verify_owner_session");assert.deepEqual(args,{p_store:shop,p_user:actor,p_session:sessionId});return {data:active,error:null}}};
 const merchant={rpc:async(name,args)=>{assert.equal(name,"owns_store");assert.deepEqual(args,{store:shop});return {data:owned,error:null}}};
 const identity=await verifyMerchantIdentity(db,token);
 assert.deepEqual(identity,{actor,sessionId});
 assert.equal(await verifyMerchantOwner(db,merchant,shop,identity),true);
 active=false;assert.equal(await verifyMerchantOwner(db,merchant,shop,identity),false);
 assert.equal(await merchantSessionActive(db,shop,identity),false);
 active=true;owned=false;assert.equal(await verifyMerchantOwner(db,merchant,shop,identity),false);
 assert.equal(await verifyMerchantIdentity(db,jwt({sub:"foreign",session_id:sessionId,exp:Math.floor(Date.now()/1000)+60})),null);
 assert.equal(await verifyMerchantIdentity(db,jwt({sub:actor,session_id:sessionId,exp:1})),null);
});
test("OAuth attempt is encrypted for one store/provider and includes session identity",()=>{
 const old=process.env.INTEGRATIONS_ENCRYPTION_KEY;
 process.env.INTEGRATIONS_ENCRYPTION_KEY=Buffer.alloc(32,42).toString("base64");
 try{
 const value=sealOAuthAttempt("a".repeat(43),{actor,sessionId},shop,"mercadopago");
 assert.deepEqual(unsealOAuthAttempt(value,shop,"mercadopago"),{actor,sessionId,verifier:"a".repeat(43)});
 assert.equal(unsealOAuthAttempt(value,shop,"melhorenvio"),null);
 assert.equal(unsealOAuthAttempt(value,actor,"mercadopago"),null);
 assert.equal(unsealOAuthAttempt("old-format",shop,"mercadopago"),null);
 }finally{if(old===undefined)delete process.env.INTEGRATIONS_ENCRYPTION_KEY;else process.env.INTEGRATIONS_ENCRYPTION_KEY=old;}
});
test("integration input limits and validates tenant/provider before privileged queries",async()=>{
 const req=x=>new Request("https://example.test",{method:"POST",body:JSON.stringify(x)});
 assert.deepEqual(await integrationInput(req({provider:"mercadopago",storeId:shop,action:"check"})),{provider:"mercadopago",storeId:shop,action:"check"});
 assert.equal(await integrationInput(req({provider:"other",storeId:shop})),null);
 assert.equal(await integrationInput(req({provider:"mercadopago",storeId:"foreign"})),null);
 assert.equal(await integrationInput(req({provider:"mercadopago",storeId:shop,extra:"a".repeat(5000)})),null);
});
