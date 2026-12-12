import {test} from "node:test";
import assert from "node:assert/strict";
import {reserveMeteredTurn,finishMeteredTurn} from "../src/features/merchant-ai/metering.server.ts";
test("IA delegates its only metered reservation and settlement to Roberto financial writer",async()=>{
 const calls=[];
 const db={rpc:async(name,args)=>{calls.push({name,args});return {data:{reserved:true},error:null};}};
 const turn={id:"request-123",conversation:"chat-123",mode:"assistant",purpose:"description",prompt:"Produto"};
 const reserve=await reserveMeteredTurn(db,"tenant-1","owner-1",turn,{input_budget:500,output_budget:100});
 assert.equal(reserve.data.reserved,true);
 const result=await finishMeteredTurn(db,"tenant-1",turn.id,{ok:true,answer:"ok",plan:null,object_key:null,model_name:"x",model_usage:{tokens:100}});
 assert.equal(result.error,null);
 assert.deepEqual(calls.map(x=>x.name),["finance_ai_reserve_operation","finance_ai_settle_operation"]);
 assert.equal(calls[0].args.req,turn.id);
 assert.equal(calls[1].args.req,turn.id);
 assert.ok(!calls.some(x=>/ai_reserve_metered|ai_finish_metered|ai_topup/.test(x.name)));
});
