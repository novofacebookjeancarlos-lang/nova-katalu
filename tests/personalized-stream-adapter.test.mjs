import {test} from "node:test";
import assert from "node:assert/strict";
import {createStreamAdapter,validateVideoDuration,viewQuota,videoViewEstimate} from "../src/features/platform-subscription/personalized-pricing/stream-adapter.server.ts";
const account="a".repeat(32),uid="b".repeat(32),shop="20000000-0000-4000-8000-000000000001",reservation="30000000-0000-4000-8000-000000000001";
const now=Date.UTC(2026,11,3);
function fixture(result,enabled=true){
  const calls=[];
  const adapter=createStreamAdapter({accountId:account,token:"fixture-only",enabled},async(url,init)=>{
    calls.push({url,init});
    return Response.json({success:true,result});
  });
  return {adapter,calls};
}
test("upload direto restringe duração, exige assinatura e não expõe chave",async()=>{
  const {adapter,calls}=fixture({uid,uploadURL:"https://upload.videodelivery.net/fixture"});
  assert.throws(()=>validateVideoDuration(10.01));
  assert.throws(()=>validateVideoDuration(0));
  await assert.rejects(adapter.reserveUpload(shop,reservation,11,now),/10 segundos/);
  assert.equal(calls.length,0);
  const result=await adapter.reserveUpload(shop,reservation,10,now);
  const body=JSON.parse(calls[0].init.body);
  assert.equal(body.maxDurationSeconds,10);
  assert.equal(body.requireSignedURLs,true);
  assert.equal(calls[0].init.headers["Upload-Creator"],shop);
  assert.equal(body.creator,undefined);
  assert.equal(body.meta.reservationId,reservation);
  assert.equal(result.expiry,new Date(now+30*60_000).toISOString());
  assert.equal(JSON.stringify(result).includes("fixture-only"),false);
  await assert.rejects(fixture({uid,uploadURL:"https://example.invalid/"}).adapter.reserveUpload(shop,reservation,10,now),/URL/);
  const disabled=fixture({},false);
  await assert.rejects(disabled.adapter.reserveUpload(shop,reservation,10,now),/indisponível/);
  assert.equal(disabled.calls.length,0);
});
test("validação após processamento confere propriedade, estado, privacidade e duração",async()=>{
  const data={uid,creator:shop,meta:{reservationId:reservation},requireSignedURLs:true,status:{state:"ready"},readyToStream:true,duration:10};
  assert.deepEqual(await fixture(data).adapter.inspect(uid,shop,reservation),{status:"ready",duration:10});
  assert.deepEqual(await fixture({...data,duration:10.001}).adapter.inspect(uid,shop,reservation),{status:"rejected"});
  assert.deepEqual(await fixture({...data,status:{state:"inprogress"}}).adapter.inspect(uid,shop,reservation),{status:"processing"});
  await assert.rejects(fixture({...data,creator:"wrong"}).adapter.inspect(uid,shop,reservation),/reserva/);
  await assert.rejects(fixture({...data,requireSignedURLs:false}).adapter.inspect(uid,shop,reservation),/proteção/);
});
test("token curto não ultrapassa vigência; franquia sem cobrança extra",async()=>{
  const {adapter,calls}=fixture({token:"fixture.token.signature"});
  assert.deepEqual(await adapter.playbackToken(uid,now,now+30_000),{token:"fixture.token.signature",expires:Math.floor(now/1000)+30});
  assert.deepEqual(JSON.parse(calls[0].init.body),{exp:Math.floor(now/1000)+30,downloadable:false});
  await assert.rejects(adapter.playbackToken(uid,now,now),/Franquia/);
  assert.equal(videoViewEstimate(12),1);
  assert.equal(videoViewEstimate(13),2);
  assert.deepEqual(viewQuota(12*2400,0,3000),{used:2400,remaining:600,coverOnly:false,warning:true});
  assert.deepEqual(viewQuota(12*2999,1,3000),{used:3000,remaining:0,coverOnly:true,warning:true});
});
