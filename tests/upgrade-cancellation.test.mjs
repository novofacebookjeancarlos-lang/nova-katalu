import {test} from "node:test";
import assert from "node:assert/strict";
import {cancelVerifiedProvider} from "../src/features/platform-subscription/upgrade-cancellation-provider.ts";
import {upgradeReference} from "../src/features/platform-subscription/upgrade-provider.server.ts";
const contract={id:"10000000-0000-4000-8000-000000000001",store_id:"20000000-0000-4000-8000-000000000001",customer_ref:"cus_fixture",provider_id:"sub_fixture",monthly_cents:499};
const remote={id:contract.provider_id,customer:contract.customer_ref,externalReference:upgradeReference(contract.id),value:4.99};
test("cancelamento confirmado e recuperação de resposta incerta",async()=>{
 let removed=false, deletes=0,snapshots=0;
 const request=async(path,init)=>{
   if(path.startsWith("/subscriptions?"))return {data:[{...remote,deleted:removed}],hasMore:false};
   assert.equal(init.method,"DELETE");deletes++;removed=true;throw Error("timeout");
 };
 await assert.rejects(cancelVerifiedProvider(contract,request,async()=>{snapshots++;}),/timeout/);
 assert.equal(await cancelVerifiedProvider(contract,request,async()=>{snapshots++;}),"already_deleted");
 assert.equal(deletes,1);assert.equal(snapshots,1);
});
test("cancelamento nunca exclui contrato divergente ou ausente",async()=>{
 for(const data of [[],[{...remote,value:9.99}],[{...remote,customer:"cus_other"}],[remote,remote]]){
  let deletes=0;await assert.rejects(cancelVerifiedProvider(contract,async(path)=>{if(!path.startsWith("/subscriptions?"))deletes++;return{data,hasMore:false};},async()=>{}));assert.equal(deletes,0);
 }
});
test("exclusão só confirmada por resposta explícita",async()=>{
 await assert.rejects(cancelVerifiedProvider(contract,async(path)=>path.startsWith("/subscriptions?")?{data:[remote],hasMore:false}:{id:contract.provider_id,deleted:false},async()=>{}),/confirmada/);
});

test("nova exclusão exige readiness e identifica resultado",async()=>{
 let ready=false;
 const result=await cancelVerifiedProvider(contract,async(path,init)=>{
   if(path.startsWith("/subscriptions?"))return {data:[remote],hasMore:false};
   assert.equal(ready,true);assert.equal(init.method,"DELETE");return {id:contract.provider_id,deleted:true};
 },async()=>{ready=true;});
 assert.equal(result,"deleted");
});
