import {test} from "node:test";
import assert from "node:assert/strict";
import {blingAuthorize,blingToken,blingProducts,previewProduct} from "../src/features/erp-export/bling-provider.ts";
test("OAuth Bling usa state, Basic, form-urlencoded e JWT",async()=>{
 const u=new URL(blingAuthorize("fixture","state-fixture"));assert.equal(u.hostname,"bling.com.br");assert.equal(u.searchParams.get("state"),"state-fixture");
 const result=await blingToken("authorization_code","fixture-code","fixture","fixture-secret",async(url,init)=>{
  assert.equal(url,"https://api.bling.com.br/Api/v3/oauth/token");assert.equal(init.headers["enable-jwt"],"1");assert.equal(init.headers.Authorization,"Basic "+Buffer.from("fixture:fixture-secret").toString("base64"));assert.equal(init.body.get("code"),"fixture-code");
  return Response.json({access_token:"fixture-access",refresh_token:"fixture-refresh",expires_in:3600});
 });
 assert.equal(result.expires_in,3600);
 await assert.rejects(blingToken("refresh_token","fixture","fixture","fixture",async()=>new Response(null,{status:429})),/BLING_LIMIT/);
});
test("prévia importa apenas produto físico simples ativo, sem inventar estoque",async()=>{
 const p={id:123,nome:"Produto",codigo:"sku",tipo:"P",situacao:"A",formato:"S",preco:12.34};
 assert.equal(previewProduct(p).priceCents,1234);assert.equal(previewProduct(p).eligible,true);assert.equal(previewProduct({...p,formato:"V"}).eligible,false);
 const result=await blingProducts("fixture",2,async(url,init)=>{assert.match(url,/pagina=2&limite=50/);assert.equal(init.headers["enable-jwt"],"1");return Response.json({data:[p]});});
 assert.equal(result.length,1);assert.ok(!("stock" in result[0]));
 await assert.rejects(blingProducts("fixture",1,async()=>new Response(null,{status:429})),/BLING_LIMIT/);
});
