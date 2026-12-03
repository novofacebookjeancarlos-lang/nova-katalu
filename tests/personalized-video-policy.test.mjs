import { test } from "node:test";
import assert from "node:assert/strict";
import { validateVideoFile, occupiedSlots, deliveryEquivalentViews, playbackDecision } from "../src/features/personalized-video/video-policy.ts";
import { createStreamClient } from "../src/features/personalized-video/stream.server.ts";
const uid="11111111111111111111111111111111", shop="20000000-0000-4000-8000-000000000001", reserve="30000000-0000-4000-8000-000000000001";
const opts={enabled:true,accountId:uid,token:"fixture-not-a-secret"};
const playback={allowed:true,ready:true,analyticsAvailable:true,nowSeconds:100,cycleEndSeconds:180,maxViews:3000,officialDeliveredSeconds:120,estimatesSinceOfficialCutoff:5};
test("valida duração e tamanho; mantém slots até exclusão confirmada",()=>{
  validateVideoFile({type:"video/mp4",durationSeconds:10,size:1024});
  for(const durationSeconds of [0,10.001,Infinity,NaN]) assert.throws(()=>validateVideoFile({type:"video/mp4",durationSeconds,size:1024}));
  assert.throws(()=>validateVideoFile({type:"image/png",durationSeconds:5,size:1024}));
  assert.equal(occupiedSlots(["reserved","uploading","processing","ready","rejected","deleting","deleted"]),6);
});
test("franquia por entrega equivalente e estimativas posteriores, com token limitado ao ciclo",()=>{
  assert.equal(deliveryEquivalentViews(120),10);
  assert.equal(deliveryEquivalentViews(13),2);
  assert.deepEqual(playbackDecision(playback),{mode:"video",expiresAt:180,consumed:15});
  for(const patch of [{allowed:false},{ready:false},{analyticsAvailable:false},{nowSeconds:180},{officialDeliveredSeconds:36000},{estimatesSinceOfficialCutoff:2990}])
    assert.deepEqual(playbackDecision({...playback,...patch}),{mode:"cover"});
});
test("upload direto privado de 10 segundos, sem credencial na resposta",async()=>{
  let calls=0;
  const client=createStreamClient({...opts,fetcher:async(url,init)=>{
    calls++; assert.equal(url,"https://api.cloudflare.com/client/v4/accounts/"+uid+"/stream/direct_upload");
    const body=JSON.parse(init.body); assert.equal(body.maxDurationSeconds,10); assert.equal(body.requireSignedURLs,true);
    assert.equal(body.creator,shop); assert.equal(body.meta.reservationId,reserve);
    return Response.json({success:true,result:{uid,uploadURL:"https://upload.videodelivery.net/"+uid}});
  }});
  const result=await client.directUpload(reserve,shop,0);
  assert.deepEqual(result,{uid,uploadUrl:"https://upload.videodelivery.net/"+uid,expiresAt:"1970-01-01T00:20:00.000Z"});
  assert.equal(calls,1);
  await assert.rejects(createStreamClient({...opts,enabled:false,fetcher:()=>{throw Error("called")}}).directUpload(reserve,shop),/indisponível/);
});
test("processamento valida vínculo, proteção e duração oficiais; não aceita resposta errada",async()=>{
  const metadata={uid,creator:shop,meta:{reservationId:reserve},requireSignedURLs:true,readyToStream:true,status:{state:"ready"},duration:10};
  const inspect=(patch)=>createStreamClient({...opts,fetcher:async()=>Response.json({success:true,result:{...metadata,...patch}})}).inspect(uid,shop,reserve);
  assert.deepEqual(await inspect({}),{status:"ready",duration:10});
  assert.deepEqual(await inspect({duration:10.001}),{status:"rejected"});
  assert.deepEqual(await inspect({requireSignedURLs:false}),{status:"rejected"});
  assert.deepEqual(await inspect({readyToStream:false}),{status:"processing"});
  await assert.rejects(inspect({creator:"other"}),/Vínculo/);
});
test("token curto e exclusão confirmada, sem repetição automática",async()=>{
  let calls=0;
  const client=createStreamClient({...opts,fetcher:async(url,init)=>{
    calls++;
    if(init.method==="DELETE")return new Response(null,{status:204});
    assert.equal(JSON.parse(init.body).exp,180);
    assert.equal(JSON.parse(init.body).downloadable,false);
    return Response.json({success:true,result:{token:"part1.part2.part3"}});
  }});
  assert.equal(await client.sign(uid,180,100),"part1.part2.part3");
  await assert.rejects(client.sign(uid,221,100),/Validade/);
  await client.remove(uid);
  assert.equal(calls,2);
  let attempts=0;
  const failing=createStreamClient({...opts,fetcher:async()=>{attempts++;throw Error("timeout")}});
  await assert.rejects(failing.directUpload(reserve,shop),/timeout/);
  assert.equal(attempts,1);
});
