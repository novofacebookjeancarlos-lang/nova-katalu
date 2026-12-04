import test from 'node:test';
import assert from 'node:assert/strict';
import {verifiedSessionClaims,verifyControlSession} from '../src/features/control/admin-session.server.ts';
const actor='10000000-0000-4000-8000-000000000003',sessionId='60000000-0000-4000-8000-000000000003';
const token=(patch={})=>'fixture.'+Buffer.from(JSON.stringify({sub:actor,session_id:sessionId,aal:'aal2',exp:Math.floor(Date.now()/1000)+3600,...patch})).toString('base64url')+'.signature';
test('claims rejected unless aal2, actor, live expiry, UUID session all match',()=>{
 assert.equal(verifiedSessionClaims(token(),actor).sessionId,sessionId);
 for(const v of [token({aal:'aal1'}),token({sub:'other'}),token({exp:1}),token({session_id:'broken'}),'malformed'])assert.equal(verifiedSessionClaims(v,actor),null);
});
test('authorization always verifies GoTrue then live DB proof; errors fail closed',async()=>{
 let calls=[];
 const db={auth:{getUser:async()=>{calls.push('auth');return {data:{user:{id:actor,email_confirmed_at:'fixture'}},error:null}}},rpc:async name=>{calls.push(name);return {data:false,error:null}}};
 assert.deepEqual(await verifyControlSession(db,token({aal:'aal1'})),{ok:false,status:403});assert.deepEqual(calls,['auth']);calls=[];
 assert.deepEqual(await verifyControlSession(db,token()),{ok:false,status:403});assert.deepEqual(calls,['auth','control_verified_admin_session']);
 db.rpc=async()=>({data:null,error:{code:'missing'}});assert.deepEqual(await verifyControlSession(db,token()),{ok:false,status:503});
 db.rpc=async()=>({data:true,error:null});assert.equal((await verifyControlSession(db,token())).ok,true);
});
