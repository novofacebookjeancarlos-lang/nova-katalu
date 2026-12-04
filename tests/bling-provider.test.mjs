import {test} from "node:test";
import assert from "node:assert/strict";
import {blingAuthorize,blingToken,blingProducts,previewProduct,blingRetryAt} from "../src/features/erp-export/bling-provider.ts";
test("OAuth Bling usa state, Basic, form-urlencoded e JWT",async()=>{
 const u=new URL(blingAuthorize("fixture","state-fixture"));assert.equal(u.hostname,"bling.com.br");assert.equal(u.searchParams.get("state"),"state-fixture");
 const result=await blingToken("authorization_code","fixture-code","fixture","fixture-secret",async(url,init)=>{
  assert.equal(url,"https://api.bling.com.br/Api/v3/oauth/token");assert.equal(init.headers["enable-jwt"],"1");assert.equal(init.headers.Accept,"1.0");assert.equal(init.headers.Authorization,"Basic "+Buffer.from("fixture:fixture-secret").toString("base64"));assert.equal(init.body.get("code"),"fixture-code");
  return Response.json({access_token:"fixture-access",refresh_token:"fixture-refresh",expires_in:3600});
 });
 assert.equal(result.expires_in,3600);
 await assert.rejects(blingToken("authorization_code","fixture","fixture","fixture",async()=>Response.json({error:{type:"invalid_client",description:"sensitive fixture"}},{status:401})),error=>error.status===401&&error.providerCode==="invalid_client"&&!error.message.includes("fixture"));
 await assert.rejects(blingToken("refresh_token","fixture","fixture","fixture",async()=>new Response(null,{status:429})),error=>error.status===429&&error.message==="BLING_LIMIT");
 await assert.rejects(blingToken("authorization_code","fixture","fixture","fixture",async(_,init)=>{
  assert.equal(init.redirect,"manual");
  return Response.redirect("https://example.com");
 }),error=>error.stage==="redirect"&&error.status===302);
 await assert.rejects(blingToken("authorization_code","fixture","fixture","fixture",async()=>Response.json({unexpected:true})),error=>error.stage==="invalid_response"&&error.status===200);
 await assert.rejects(blingToken("authorization_code","fixture","fixture","fixture",async()=>{throw new TypeError("sensitive fixture");}),error=>error.stage==="transport"&&!error.message.includes("fixture"));
});
test("prévia importa apenas produto físico simples ativo, sem inventar estoque",async()=>{
 const p={id:123,nome:"Produto",codigo:"sku",tipo:"P",situacao:"A",formato:"S",preco:12.34};
 assert.equal(previewProduct(p).priceCents,1234);assert.equal(previewProduct(p).eligible,true);assert.equal(previewProduct({...p,formato:"V"}).eligible,false);
 const result=await blingProducts("fixture",2,async(url,init)=>{assert.match(url,/pagina=2&limite=50/);assert.equal(init.headers["enable-jwt"],"1");return Response.json({data:[p]});});
 assert.equal(result.length,1);assert.ok(!("stock" in result[0]));
 await assert.rejects(blingProducts("fixture",1,async()=>new Response(null,{status:429})),/BLING_LIMIT/);
});

test("retorno do Bling abre o ERP e só interpreta resultados públicos conhecidos", async () => {
 const {blingReturnUrl,readBlingReturn}=await import("../src/features/erp-export/bling-return.ts");
 for (const result of ["connected","error","unavailable","oauth_rejected","rate_limited","credentials","storage_error"]) {
  const url=new URL(blingReturnUrl(result));
  assert.equal(url.origin,"https://app.kataluu.com.br");
  assert.equal(url.pathname,"/painel");
  assert.equal(readBlingReturn(url.search),result);
  assert.deepEqual([...url.searchParams.keys()],["secao","upgrade","bling"]);
 }
 assert.equal(readBlingReturn("?secao=upgrades&upgrade=erp_export&bling=arbitrary"),undefined);
 assert.equal(readBlingReturn("?bling=connected"),undefined);
});

test("sincronização Bling preserva identidade, estoque e valor do pedido", async () => {
 const {blingStock,blingProductSnapshot,blingSalePayload,blingCreateSale,blingPostSaleStock}=await import("../src/features/erp-export/bling-sync-provider.ts");
 const id="20000000-0000-4000-8000-000000000101";
 const variant="20000000-0000-4000-8000-000000000102";
 const balances=await blingStock("fixture",["123","456"],async(url,init)=>{
  assert.deepEqual(new URL(url).searchParams.getAll("idsProdutos[]"),["123","456"]);
  assert.equal(init.headers.Authorization,"Bearer fixture");
  return Response.json({data:[{produto:{id:123},saldoVirtualTotal:4.75},{produto:{id:456},saldoVirtualTotal:-2}]});
 });
 assert.deepEqual([...balances],[["123",4],["456",0]]);
 const inactive=await blingProductSnapshot("fixture","123",async()=>new Response(null,{status:404}));
 assert.equal(inactive.active,false);
 const active=await blingProductSnapshot("fixture","123",async()=>Response.json({data:{id:123,nome:"Caneta",codigo:"QA",tipo:"P",situacao:"A",formato:"S",preco:7.5}}));
 assert.deepEqual(active,{name:"Caneta",price:750,active:true});
 const order={id,date:"2026-12-04",items:[{variant,name:"Caneta",quantity:2,price_cents:750}],shipping:200,discount:100,total:1600};
 const payload=blingSalePayload(order,"42",new Map([[variant,"123"]]));
 assert.deepEqual(payload,{numeroLoja:id,data:"2026-12-04",contato:{id:42},itens:[{produto:{id:123},descricao:"Caneta",quantidade:2,valor:7.5}],desconto:{valor:1,unidade:"REAL"},transporte:{frete:2}});
 assert.throws(()=>blingSalePayload({...order,total:1599},"42",new Map([[variant,"123"]])),/BLING_ORDER_TOTAL/);
 assert.throws(()=>blingSalePayload(order,"42",new Map()));
 const created=await blingCreateSale("fixture",payload,async(url,init)=>{
  assert.equal(new URL(url).pathname,"/Api/v3/pedidos/vendas");
  assert.equal(init.method,"POST");assert.equal(init.redirect,"manual");
  assert.deepEqual(JSON.parse(init.body),payload);
  return Response.json({data:{id:945}},{status:201});
 });
 assert.equal(created,"945");
 await blingPostSaleStock("fixture",created,async(url,init)=>{
  assert.equal(new URL(url).pathname,"/Api/v3/pedidos/vendas/945/lancar-estoque");
  assert.equal(init.method,"POST");assert.equal(init.body,undefined);
  return new Response(null,{status:204});
 });
});

test("Bling respeita Retry-After e usa uma hora quando o prazo não vem",()=>{
 const now=Date.parse("2026-12-04T14:00:00.000Z");
 assert.equal(blingRetryAt("120",now),"2026-12-04T14:02:00.000Z");
 assert.equal(blingRetryAt("Fri, 04 Dec 2026 14:03:00 GMT",now),"2026-12-04T14:03:00.000Z");
 assert.equal(blingRetryAt(null,now),"2026-12-04T15:00:00.000Z");
 assert.equal(blingRetryAt("invalid",now),"2026-12-04T15:00:00.000Z");
});
