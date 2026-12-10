import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  preferencePayload, confirmMerchantPayment, mpMode, storefrontFeatureEnabled,
} from "../src/features/storefront-checkout/mercadopago.server.ts";
import {
  parseShippingRates, shippingProduct, meShippingOrigin,
} from "../src/features/storefront-checkout/melhorenvio.server.ts";
import { requestRateDigest } from "../src/features/storefront-checkout/rate.server.ts";

const order={
  id:"10000000-0000-4000-8000-000000000001",
  store_id:"20000000-0000-4000-8000-000000000001",
  store_slug:"loja-exemplo",buyer_email:"comprador@example.test",
  total_cents:11800,shipping_cents:1800,
  items:[{variant:"40000000-0000-4000-8000-000000000001",
    product:"30000000-0000-4000-8000-000000000001",
    name:"Camiseta",label:"M",quantity:2,price_cents:5000,cost_cents:2500}],
};
test("Mercado Pago: preferência nasce de preço servidor e slug público",()=>{
  const p=preferencePayload(order,"https://example.test");
  assert.equal(p.external_reference,order.id);
  assert.equal(p.items[0].unit_price,50);
  assert.equal(p.items[0].quantity,2);
  assert.equal(p.back_urls.success,
    "https://example.test/loja/loja-exemplo?pagamento=aprovado");
  assert.equal(p.shipments.cost,18);
  assert.equal(p.payment_methods, undefined);
  assert.deepEqual(preferencePayload({...order,maxInstallments:6},"https://example.test").payment_methods,
    {installments:6});
  assert.throws(()=>preferencePayload({...order,total_cents:11801},"https://example.test"),/divergente/);
  assert.throws(()=>preferencePayload({...order,items:[{...order.items[0],price_cents:-100}]},"https://example.test"),/inválido/);
});
test("Mercado Pago: token de outra loja, total e sandbox/produção divergentes negados",()=>{
  const payment={id:"12345",external_reference:order.id,status:"approved",
    transaction_amount:118,collector_id:"123",currency_id:"BRL",live_mode:false};
  assert.equal(confirmMerchantPayment(payment,order,"123","sandbox"),11800);
  assert.throws(()=>confirmMerchantPayment({...payment,collector_id:"999"},order,"123","sandbox"),/não pertence/);
  assert.throws(()=>confirmMerchantPayment({...payment,transaction_amount:117.99},order,"123","sandbox"),/diferente/);
  assert.throws(()=>confirmMerchantPayment({...payment,transaction_amount:118.001},order,"123","sandbox"),/inválido/);
  assert.throws(()=>confirmMerchantPayment({...payment,external_reference:"outro"},order,"123","sandbox"),/não pertence/);
  assert.throws(()=>confirmMerchantPayment({...payment,live_mode:true},order,"123","sandbox"),/não pertence/);
  assert.throws(()=>confirmMerchantPayment({...payment,live_mode:"true"},order,"123","production"),/não pertence/);
  assert.equal(confirmMerchantPayment({...payment,live_mode:undefined},order,"123","sandbox"),11800);
  assert.equal(confirmMerchantPayment({...payment,live_mode:true},order,"123","production"),11800);
  assert.throws(()=>confirmMerchantPayment({...payment,currency_id:"USD"},order,"123","sandbox"),/não pertence/);
  assert.equal(mpMode({}),"sandbox");
  assert.throws(()=>mpMode({MP_MODE:"production"}),/não homologada/);
  assert.equal(mpMode({MP_MODE:"production",MP_PRODUCTION_ENABLED:"true"}),"production");
  assert.equal(storefrontFeatureEnabled({}),false);
  assert.equal(storefrontFeatureEnabled({ENABLE_COMMERCE_OAUTH:"true",
    STOREFRONT_CHECKOUT_ENABLED:"true"}),true);
});
test("Melhor Envio: usa preço final, prazo e peso reais, ignora respostas ruins",()=>{
  const rates=parseShippingRates([
    {id:1,name:"PAC",company:{name:"Correios"},price:"30.00",
      custom_price:"24.90",delivery_time:5,custom_delivery_time:4},
    {id:2,name:"SEDEX",company:{name:"Correios"},custom_price:"38.00",delivery_time:2},
    {id:3,name:"Indisponível",custom_price:"0.00",error:"Sem cobertura"},
    {id:4,name:"Sem preço",price:"20"},
  ]);
  assert.deepEqual(rates.map(q=>[q.serviceId,q.priceCents,q.days]),
    [["1",2490,4],["2",3800,2]]);
  const product=shippingProduct({id:"item-1",quantity:2,unit_price_cents:5000,
    width_cm:20,height_cm:10,length_cm:30,weight_kg:0.3});
  assert.deepEqual(product,{id:"item-1",quantity:2,insurance_value:50,
    width:20,height:10,length:30,weight:0.3});
  assert.throws(()=>shippingProduct({...product,width_cm:0,unit_price_cents:5000,
    height_cm:10,length_cm:30,weight_kg:0.3}),/dimensões/);
  assert.equal(meShippingOrigin({}),"https://sandbox.melhorenvio.com.br");
  assert.throws(()=>meShippingOrigin({ME_MODE:"production"}),/não homologado/);
});
test("Rate-limit: IP jamais gravado em claro e falta de Cloudflare bloqueia",()=>{
  const req=new Request("https://example.test",{headers:{"cf-connecting-ip":"203.0.113.77"}});
  const secret="long-testing-random-secret-key-not-prod";
  const a=requestRateDigest(req,order.store_id,"quote",secret);
  assert.equal(a.length,64);assert.equal(a.includes("203.0.113.77"),false);
  assert.notEqual(requestRateDigest(req,order.store_id,"checkout",secret),a);
  assert.notEqual(requestRateDigest(req,"different-store","quote",secret),a);
  assert.throws(()=>requestRateDigest(new Request("https://example.test"),
    order.store_id,"quote",secret),/indisponível/);
});

test("Mercado Pago: desconto e frete correspondem ao total aprovado",()=>{
  const p=preferencePayload({...order,discount_cents:1000,total_cents:10800},"https://example.test");
  assert.equal(p.items.reduce((a,b)=>a+b.unit_price*b.quantity,0)+p.shipments.cost,108);
  assert.throws(()=>preferencePayload({...order,discount_cents:1000,total_cents:11800},"https://example.test"),/divergente/);
});

test("Melhor Envio: volumes de cotação e dados fiscais estritos",async()=>{
 const {parseShipmentVolumes}=await import("../src/features/storefront-checkout/melhorenvio.server.ts");
 const {shipmentRequest,providerShipmentState,confirmedAction,privatePrintUrl}=await import("../src/features/shipping/contracts.ts");
 assert.deepEqual(parseShipmentVolumes([{dimensions:{height:12,width:18,length:30},weight:"0.3"}]),[{height:12,width:18,length:30,weight:.3}]);
 assert.deepEqual(parseShipmentVolumes([{dimensions:{height:0,width:18,length:30},weight:"0.3"}]),[]);
 assert.equal(providerShipmentState({status:"pending"}),"cart");
 assert.equal(providerShipmentState({status:"released",paid_at:"2026-12-01"}),"paid");
 assert.equal(providerShipmentState({status:"released",generated_at:"2026-12-01"}),"generated");
 assert.equal(confirmedAction("buy","cart"),false);assert.equal(confirmedAction("buy","paid"),true);
 assert.equal(confirmedAction("cancel","generated"),false);assert.equal(confirmedAction("cancel","cancelled"),true);
 assert.throws(()=>privatePrintUrl("https://other.example.test/label"),/inválido/);
 assert.equal(privatePrintUrl("https://sandbox.melhorenvio.com.br/label"),"https://sandbox.melhorenvio.com.br/label");
 const base={shop:order.store_id,orderId:order.id};
 assert.equal(shipmentRequest.safeParse({...base,action:"buy",expectedPriceCents:1}).success,true);
 assert.equal(shipmentRequest.safeParse({...base,action:"buy",expectedPriceCents:-1}).success,false);
 assert.equal(shipmentRequest.safeParse({...base,action:"create",sender:{},recipientDocument:"1",invoiceKey:"1"}).success,false);
});

test("Rateio de desconto preserva quantidades e total de centavos",async()=>{
 const {discountedLines}=await import("../src/lib/discount-allocation.ts");
 const lines=[{variant:"a",quantity:3,price_cents:301},{variant:"b",quantity:2,price_cents:1299}];
 const net=discountedLines(lines,777);
 assert.equal(net.reduce((sum,line)=>sum+line.quantity*line.price_cents,0),2724);
 assert.equal(net.filter(line=>line.variant==="a").reduce((sum,line)=>sum+line.quantity,0),3);
 assert.equal(net.filter(line=>line.variant==="b").reduce((sum,line)=>sum+line.quantity,0),2);
 assert.throws(()=>discountedLines(lines,3501),/Desconto inválido/);
});

import { validMercadoPagoCheckoutUrl } from "../src/features/storefront-checkout/contracts.ts";
import { recoveredPreferenceMatches } from "../src/features/storefront-checkout/mercadopago.server.ts";
test("Mercado Pago: aceita os domínios oficiais globais e brasileiros, não redireciona a terceiros",()=>{
 for(const host of ["www.mercadopago.com","sandbox.mercadopago.com","www.mercadopago.com.br","sandbox.mercadopago.com.br"])assert.equal(validMercadoPagoCheckoutUrl("https://"+host+"/checkout/v1/redirect?pref_id=abc"),"https://"+host+"/checkout/v1/redirect?pref_id=abc");
 for(const url of ["https://mercadopago.com.evil.test/checkout","https://www.mercadopago.com@evil.test/checkout","http://www.mercadopago.com/checkout","https://www.mercadopago.com:444/checkout"])assert.throws(()=>validMercadoPagoCheckoutUrl(url),/inválido/);
});
test("Mercado Pago: recuperação só aceita a referência, conta, moeda e total originais",()=>{
 const p={id:"pref-1",external_reference:order.id,collector_id:123,items:[{currency_id:"BRL",quantity:2,unit_price:50}],shipments:{cost:18}};
 assert.equal(recoveredPreferenceMatches(p,order,"123"),true);
 assert.equal(recoveredPreferenceMatches(p,order,"999"),false);
 assert.equal(recoveredPreferenceMatches({...p,external_reference:"outro"},order,"123"),false);
 assert.equal(recoveredPreferenceMatches({...p,shipments:{cost:17}},order,"123"),false);
 assert.equal(recoveredPreferenceMatches({...p,items:[{currency_id:"USD",quantity:2,unit_price:50}]},order,"123"),false);
});

import { safePreferenceErrorCode } from "../src/features/storefront-checkout/mercadopago.server.ts";
import { paymentProviderMessage } from "../src/features/storefront/shared/order-errors.ts";
test("Mercado Pago: diagnóstico seguro distingue autorização e restrição da conta",()=>{
 assert.equal(safePreferenceErrorCode({error:"collector_does_not_comply_with_current_regulation"}),"collector_does_not_comply_with_current_regulation");
 assert.equal(safePreferenceErrorCode({cause:[{code:"invalid_access_token"}]}),"invalid_access_token");
 assert.equal(safePreferenceErrorCode({error:"segredo de teste",message:"email de teste"}),undefined);
 assert.match(paymentProviderMessage("MP_AUTHORIZATION",403),/renovada.*HTTP 403/);
 assert.equal(paymentProviderMessage("unknown"),undefined);
});


test("Melhor Envio: cotação mantém POST e autorização apenas em redirecionamento oficial",async()=>{
  const {requestShippingQuote}=await import("../src/features/storefront-checkout/melhorenvio.server.ts");
  const calls=[];
  const result=await requestShippingQuote("https://melhorenvio.com.br","fake-token","Katalu (teste@example.test)",{products:[]},async(url,init)=>{
    calls.push({url,init});
    if(calls.length===1)return new Response(null,{status:301,headers:{location:"https://www.melhorenvio.com.br/api/v2/me/shipment/calculate"}});
    return Response.json([]);
  });
  assert.deepEqual(result,[]);
  assert.equal(calls.length,2);
  assert.equal(calls[1].init.method,"POST");
  assert.equal(calls[1].init.headers.Authorization,"Bearer fake-token");
  assert.equal(calls[1].init.body,calls[0].init.body);
  await assert.rejects(requestShippingQuote("https://melhorenvio.com.br","fake-token","test",{products:[]},async()=>new Response(null,{status:302,headers:{location:"https://evil.example/api/v2/me/shipment/calculate"}})),e=>e.code==="ME_REDIRECT");
  await assert.rejects(requestShippingQuote("https://melhorenvio.com.br","fake-token","test",{products:[]},async()=>new Response(null,{status:403})),e=>e.code==="ME_AUTHORIZATION"&&e.status===403);
});


test("Melhor Envio: extrai classificação segura de erros aninhados sem expor mensagem",async()=>{
  const {shippingValidationDetails}=await import("../src/features/storefront-checkout/melhorenvio.server.ts");
  assert.deepEqual(shippingValidationDetails({error:{message:"Nenhum serviço de transportadora disponível"},access_token:"private"}),{fields:[],reason:"SERVICE"});
  assert.deepEqual(shippingValidationDetails({errors:{"products.0.weight":["Peso inválido"],"unknown-secret-field":["private"]}}),{fields:["products.0.weight"],reason:"MEASURES"});
});


test("Melhor Envio: identifica lista de serviços configurados sem revelar dados da conta",async()=>{
  const {configuredShippingServices,inspectShippingAppSettings}=await import("../src/features/storefront-checkout/melhorenvio.server.ts");
  assert.equal(configuredShippingServices({data:{services:[]}}),"empty");
  assert.equal(configuredShippingServices({services:[{id:1,active:false},{id:2,enabled:0}]}),"disabled");
  assert.equal(configuredShippingServices({services:[{id:1,active:true}]}),"present");
  assert.equal(configuredShippingServices({data:{unknown:[]}}),"unknown");
  let calls=0;
  assert.equal(await inspectShippingAppSettings("https://melhorenvio.com.br","fake","test",async(url,init)=>{
    calls++;assert.equal(init.method,"GET");assert.equal(init.redirect,"manual");
    return Response.json({services:[]});
  }),"APP_SERVICES_EMPTY");
  assert.equal(calls,1);
  assert.equal(await inspectShippingAppSettings("https://melhorenvio.com.br","fake","test",async()=>new Response(null,{status:404})),"APP_SETTINGS_NOT_FOUND");
  assert.equal(await inspectShippingAppSettings("https://melhorenvio.com.br","fake","test",async()=>new Response(null,{status:302,headers:{location:"https://evil.example/api/v2/me/shipment/app-settings"}})),"APP_SETTINGS_REDIRECT");
});
