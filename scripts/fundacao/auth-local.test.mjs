import assert from 'node:assert/strict';
import {createHmac,randomBytes} from 'node:crypto';
const base='http://eva-auth:9999';
const password='Fixture-'+randomBytes(24).toString('hex');
const email='eva-fixture@example.invalid';
const request=async(path,{method='GET',body,token}={})=>{
 const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
 let data;try{data=await r.json()}catch{data={}}
 return {status:r.status,ok:r.ok,data};
};
const requireOk=(r,label)=>{assert.equal(r.ok,true,label+' status '+r.status);return r.data};
const claims=t=>JSON.parse(Buffer.from(t.split('.')[1],'base64url').toString());
const sign=(payload)=>{const header=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),body=Buffer.from(JSON.stringify(payload)).toString('base64url');const value=header+'.'+body;return value+'.'+createHmac('sha256',process.env.EVA_AUTH_FIXTURE_KEY).update(value).digest('base64url')};
const totp=secret=>{
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits=0,v=0,bytes=[];
 for(const char of secret.toUpperCase().replace(/=+$/,'')){const x=alphabet.indexOf(char);assert.ok(x>=0);v=(v<<5)|x;bits+=5;if(bits>=8){bytes.push((v>>>(bits-8))&255);bits-=8}}
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
 const mac=createHmac('sha1',Buffer.from(bytes)).update(counter).digest();const offset=mac.at(-1)&15;
 return String((mac.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
};
let healthy=false;
for(let i=0;i<60;i++){try{if((await fetch(base+'/health')).ok){healthy=true;break}}catch{}await new Promise(r=>setTimeout(r,1000))}
assert.ok(healthy,'GoTrue did not start');
const signed=requireOk(await request('/signup',{method:'POST',body:{email,password}}),'signup');
let login=requireOk(await request('/token?grant_type=password',{method:'POST',body:{email,password}}),'password login');
assert.equal(claims(login.access_token).aal,'aal1');
assert.ok(claims(login.access_token).session_id);
requireOk(await request('/user',{token:login.access_token}),'valid JWT');
assert.equal((await request('/token?grant_type=password',{method:'POST',body:{email,password:'invalid-fixture'}})).ok,false);
const old=claims(login.access_token);
const expired=sign({...old,exp:Math.floor(Date.now()/1000)-1000});
assert.equal((await request('/user',{token:expired})).ok,false,'expired JWT accepted');
const corrupted=login.access_token.slice(0,-8)+'aaaaaaaa';
assert.equal((await request('/user',{token:corrupted})).ok,false,'bad signature accepted');
console.log('GoTrue signup/login, wrong password, valid/expired/invalid signature JWT: PASS');
const factor=requireOk(await request('/factors',{method:'POST',token:login.access_token,body:{factor_type:'totp',friendly_name:'fixture'}}),'enroll TOTP');
const challenge=requireOk(await request('/factors/'+factor.id+'/challenge',{method:'POST',token:login.access_token,body:{}}),'challenge TOTP');
const verified=requireOk(await request('/factors/'+factor.id+'/verify',{method:'POST',token:login.access_token,body:{challenge_id:challenge.id,code:totp(factor.totp.secret)}}),'verify TOTP');
assert.equal(claims(verified.access_token).aal,'aal2');
console.log('GoTrue AAL1 -> AAL2 TOTP: PASS');
const refreshed=verified.refresh_token;
requireOk(await request('/logout?scope=global',{method:'POST',token:verified.access_token}),'logout');
assert.equal((await request('/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:refreshed}})).ok,false,'revoked refresh accepted');
const postLogout=await request('/user',{token:verified.access_token});
console.log('GoTrue global logout/refresh revocation: PASS; old access token HTTP '+postLogout.status+' (application session guard still required)');

const replacement='Fixture-Rotated-'+randomBytes(24).toString('hex');
const reLogin=requireOk(await request('/token?grant_type=password',{method:'POST',body:{email,password}}),'reauth after logout');
assert.equal(claims(reLogin.access_token).aal,'aal1');
const secondChallenge=requireOk(await request('/factors/'+factor.id+'/challenge',{method:'POST',token:reLogin.access_token,body:{}}),'challenge after reauth');
const secondVerified=requireOk(await request('/factors/'+factor.id+'/verify',{method:'POST',token:reLogin.access_token,body:{challenge_id:secondChallenge.id,code:totp(factor.totp.secret)}}),'verify after reauth');
requireOk(await request('/user',{method:'PUT',token:secondVerified.access_token,body:{password:replacement}}),'rotate password');
assert.equal((await request('/token?grant_type=password',{method:'POST',body:{email,password}})).ok,false,'old password still valid');
let rotated=requireOk(await request('/token?grant_type=password',{method:'POST',body:{email,password:replacement}}),'login rotated password');
assert.equal(claims(rotated.access_token).aal,'aal1');
console.log('GoTrue reauthentication and password rotation: PASS');
const primaryChallenge=requireOk(await request('/factors/'+factor.id+'/challenge',{method:'POST',token:rotated.access_token,body:{}}),'primary challenge');
const primary=requireOk(await request('/factors/'+factor.id+'/verify',{method:'POST',token:rotated.access_token,body:{challenge_id:primaryChallenge.id,code:totp(factor.totp.secret)}}),'primary verification');
const backup=requireOk(await request('/factors',{method:'POST',token:primary.access_token,body:{factor_type:'totp',friendly_name:'backup fixture'}}),'enroll independent backup factor');
const bc=requireOk(await request('/factors/'+backup.id+'/challenge',{method:'POST',token:primary.access_token,body:{}}),'backup enrollment challenge');
const bv=requireOk(await request('/factors/'+backup.id+'/verify',{method:'POST',token:primary.access_token,body:{challenge_id:bc.id,code:totp(backup.totp.secret)}}),'backup enrollment verification');
requireOk(await request('/logout?scope=global',{method:'POST',token:bv.access_token}),'logout before backup recovery');
const recovery=requireOk(await request('/token?grant_type=password',{method:'POST',body:{email,password:replacement}}),'recovery login');
assert.equal(claims(recovery.access_token).aal,'aal1');
const rc=requireOk(await request('/factors/'+backup.id+'/challenge',{method:'POST',token:recovery.access_token,body:{}}),'backup recovery challenge');
const rv=requireOk(await request('/factors/'+backup.id+'/verify',{method:'POST',token:recovery.access_token,body:{challenge_id:rc.id,code:totp(backup.totp.secret)}}),'backup recovery verification');
assert.equal(claims(rv.access_token).aal,'aal2');
console.log('GoTrue recovery with independent previously verified TOTP factor: PASS');
// Leave only this ephemeral session to validate the actual auth.sessions.factor_id in SQL.
// The enclosing shell destroys the entire database immediately afterwards.

