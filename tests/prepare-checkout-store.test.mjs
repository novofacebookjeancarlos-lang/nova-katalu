import assert from "node:assert/strict";
import { test } from "node:test";
import { prepareCheckoutStore } from "../src/features/onboarding/prepare-for-checkout.ts";
import { selectableStorefrontIds } from "../src/features/storefront/config/defaults.ts";

function dbFixture(existing = null, failing = "") {
 const state={store:existing,inserts:0,rpc:[]};
 const query=()=>({eq(){return this;},limit(){return this;},async maybeSingle(){return {data:state.store,error:null};}});
 const db={
  from(table){
   assert.equal(table,"stores");
   return {select(){return query();},
    insert(values){state.inserts++;state.store={...values,id:"shop-created",onboarding_step:1,sales_mode:"catalog",suspended_at:null};
     return {select(){return {async single(){return {data:state.store,error:null};}};}};}
   };
  },
  async rpc(method,args){
   state.rpc.push({method,args});
   if(method===failing)return {data:null,error:{code:"P0001",message:"Database internals"}};
   if(method==="choose_store_sales_mode"){state.store.sales_mode=args.mode;return {data:null,error:null};}
   if(method==="save_store_theme_patch"){state.store.onboarding_step=args.p_onboarding;return {data:{revision:1,draft:state.store.draft},error:null};}
   throw Error("unexpected RPC "+method);
  }
 };
 return {db,state};
}
test("tenant é preparado antes do layout sem gerar cobrança ou acesso",async()=>{
 const {db,state}=dbFixture();
 assert.deepEqual(await prepareCheckoutStore(db,"owner-id","Ateliê Aurora","storefront"),{id:"shop-created",slug:"atelie-aurora"});
 assert.equal(state.inserts,1);
 assert.deepEqual(state.store.draft,{name:"Ateliê Aurora",layoutId:"classico"});
 assert.equal(state.store.onboarding_step,6);
 assert.deepEqual(state.rpc.map(x=>x.method),["choose_store_sales_mode","save_store_theme_patch"]);
 assert.deepEqual(state.rpc[1].args.p_patch,{});
 assert.ok(!state.rpc.some(x=>/payment|charge|publish|grant|subscription/.test(x.method)));
});
test("cadastro existente continua sem loja duplicada e preserva rascunho",async()=>{
 const original={id:"shop-existing",slug:"minha-loja",draft:{name:"Minha Loja",layoutId:"colecoes"},onboarding_step:2,sales_mode:"catalog",suspended_at:null};
 const {db,state}=dbFixture(original);
 await prepareCheckoutStore(db,"owner","Outra marca");
 assert.equal(state.inserts,0);
 assert.equal(state.store.draft.layoutId,"colecoes");
 assert.equal(state.store.onboarding_step,6);
 assert.deepEqual(state.rpc.map(x=>x.method),["save_store_theme_patch"]);
});
test("loja suspensa não é modificada nem ativada",async()=>{
 const existing={id:"s",slug:"brand",draft:{name:"Brand"},onboarding_step:7,sales_mode:"catalog",suspended_at:"2026-12-01"};
 const {db,state}=dbFixture(existing);
 await assert.rejects(()=>prepareCheckoutStore(db,"owner","Brand","storefront"),/não está disponível/);
 assert.equal(state.rpc.length,0);
});
test("falha protegida não vira sucesso",async()=>{
 const {db}=dbFixture(null,"save_store_theme_patch");
 await assert.rejects(()=>prepareCheckoutStore(db,"owner","Marca teste"),/Não foi possível preparar/);
});
test("a seleção mostra exclusivamente Moda e Catálogo clássico",()=>{
 assert.deepEqual([...selectableStorefrontIds],["colecoes","classico"]);
});
