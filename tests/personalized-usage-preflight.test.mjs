import test from "node:test";
import assert from "node:assert/strict";
import {minimumForUsage,planUsageIssue} from "../src/features/platform-subscription/personalized-pricing/usage.ts";
import {upgradeErrorMessage} from "../src/features/platform-subscription/personalized-pricing/upgrade-errors.ts";
import {planUsage} from "../src/features/platform-subscription/personalized-pricing/usage.server.ts";
const selection={tipo:"catalogo",faixaProdutos:50,faixaFotos:5};
test("loja de teste com 43 produtos e 71 fotos pode escolher 100 sem exclusão",()=>{
 assert.deepEqual(minimumForUsage(selection,{products:43,photos:71}),{...selection,faixaFotos:100});
 assert.equal(minimumForUsage(selection,{products:43,photos:101}),null);
 assert.equal(planUsageIssue({products:43,photos:71},{...selection,faixaFotos:100}),null);
 assert.equal(planUsageIssue({products:43,photos:71},selection),"PLAN_PHOTOS_LIMIT");
 assert.match(upgradeErrorMessage(Error("PLAN_PHOTOS_LIMIT")),/variações/);
});
test("inicia na primeira faixa compatível e preserva contratos maiores",()=>{
 assert.deepEqual(minimumForUsage(selection,{products:51,photos:11}),{...selection,faixaProdutos:150,faixaFotos:20});
 assert.deepEqual(minimumForUsage({...selection,faixaProdutos:500,faixaFotos:30},{products:1,photos:1}),{...selection,faixaProdutos:500,faixaFotos:30});
 assert.equal(planUsageIssue({products:51,photos:1},selection),"PLAN_PRODUCTS_LIMIT");
 assert.equal(planUsageIssue({products:50,photos:5},selection),null);
});
test("consulta uso real e não presume zero diante de falha",async()=>{
 assert.deepEqual(await planUsage({rpc:async(name,args)=>{assert.equal(name,"personalized_plan_usage");assert.deepEqual(args,{shop:"test"});return {data:{products:43,photos:71},error:null}}},"test"),{products:43,photos:71});
 await assert.rejects(planUsage({rpc:async()=>({data:null,error:{}})},"test"),/PLAN_USAGE_UNAVAILABLE/);
});
