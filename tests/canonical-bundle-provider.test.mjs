import test from "node:test";
import assert from "node:assert/strict";
import {issueProportionalPix} from "../src/features/commercial-core/canonical-bundle-provider.server.ts";
const intent={customer:"cus_fixture",reference:"katalu-commercial-11111111-1111-4111-8111-111111111111",amountCents:700,dueOn:"2026-12-05"};
const payment={id:"pay_fixture",customer:intent.customer,externalReference:intent.reference,value:7,billingType:"PIX",dueDate:intent.dueOn,status:"PENDING"};
test("proportional POST timeout uses exact reference to recover without another charge",async()=>{
 let claimed=false,remote=null,posts=0;
 const claim=async()=>{if(claimed)return false;claimed=true;return true};
 const request=async(path,init)=>{
  if(path.startsWith("/payments?"))return {data:remote?[remote]:[],hasMore:false};
  if(path==="/payments"&&init?.method==="POST"){
   posts++;const body=JSON.parse(init.body);assert.equal(body.value,7);assert.equal(body.externalReference,intent.reference);
   remote=payment;throw Error("timeout after provider commit");
  }
  if(path==="/payments/pay_fixture")return remote;
  assert.fail(path);
 };
 await assert.rejects(issueProportionalPix(request,intent,claim,true),/timeout/);
 assert.equal((await issueProportionalPix(request,intent,claim,true)).id,"pay_fixture");
 assert.equal(posts,1);
});
test("ambiguous references, foreign customer, mismatched cents and below minimum fail without creating payment",async()=>{
 for(const data of [[payment,payment],[{...payment,customer:"cus_other"}],[{...payment,value:8}]]){
  await assert.rejects(issueProportionalPix(async()=>({data,hasMore:false}),intent,async()=>assert.fail("claimed"),true));
 }
 await assert.rejects(issueProportionalPix(async()=>assert.fail("requested"),{...intent,amountCents:499},async()=>true,true),/BILLING_PIX_INTENT/);
});
test("read-only recovery with no remote object cannot create charge",async()=>{
 const result=await issueProportionalPix(async()=>({data:[],hasMore:false}),intent,async()=>assert.fail("claimed"),false);
 assert.equal(result,null);
});

test("lifetime Pix creates one standalone charge and reads the QR code",async()=>{
 const {issueStandalonePix,readPixPayment}=await import("../src/features/commercial-core/standalone-pix.server.ts");
 const lifetime={...intent,reference:"katalu-lifetime-11111111-1111-4111-8111-111111111111",amountCents:7990};
 const charge={...payment,externalReference:lifetime.reference,value:79.90};
 const qr={encodedImage:"iVBORw0KGgoAAAA=",payload:"000201fixture",expirationDate:"2099-01-01 00:00:00"};
 let created=false;
 const request=async(path,init)=>{
  if(path.startsWith("/payments?")){
   assert.equal(new URLSearchParams(path.split("?")[1]).get("externalReference"),lifetime.reference);
   return {data:created?[charge]:[],hasMore:false};
  }
  if(path==="/payments"&&init?.method==="POST"){
   assert.equal(created,false);
   assert.deepEqual(JSON.parse(init.body),{
    customer:lifetime.customer,externalReference:lifetime.reference,value:79.9,
    billingType:"PIX",dueDate:lifetime.dueOn,description:"Licença vitalícia Katáluu",
   });
   created=true;
   return charge;
  }
  if(path==="/payments/pay_fixture")return charge;
  if(path==="/payments/pay_fixture/pixQrCode")return qr;
  assert.fail(path);
 };
 const issued=await issueStandalonePix(request,"lifetime",lifetime,async()=>true,true);
 assert.deepEqual(await readPixPayment(request,issued),{
  id:charge.id,amountCents:7990,dueOn:lifetime.dueOn,...qr,
 });
 assert.deepEqual(await issueStandalonePix(request,"lifetime",lifetime,async()=>assert.fail("duplicate claim"),true),charge);
 assert.equal(await readPixPayment(async()=>assert.fail("requested QR"),{...charge,status:"RECEIVED"}),null);
});

test("lifetime Pix rejects cross-flow references and subscriptions",async()=>{
 const {issueStandalonePix}=await import("../src/features/commercial-core/standalone-pix.server.ts");
 const neverClaim=async()=>assert.fail("claimed");
 await assert.rejects(issueStandalonePix(async()=>assert.fail("requested"),"lifetime",intent,neverClaim,true),/BILLING_PIX_INTENT/);
 const lifetime={...intent,reference:intent.reference.replace("commercial","lifetime")};
 const linked={...payment,externalReference:lifetime.reference,subscription:"sub_fixture"};
 await assert.rejects(issueStandalonePix(async()=>({data:[linked],hasMore:false}),"lifetime",lifetime,neverClaim,true),/BILLING_IDENTITY_MISMATCH/);
});
