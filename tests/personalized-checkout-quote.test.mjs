import { test } from "node:test";
import assert from "node:assert/strict";
import { preparePersonalizedQuote, personalizedQuoteResponse } from "../src/features/platform-subscription/personalized-pricing/quote.server.ts";
import { assessPlanChange, assessVideoChange, usageStatus } from "../src/features/platform-subscription/personalized-pricing/change-policy.ts";
import { pricingConfig } from "../src/features/platform-subscription/personalized-pricing/pricing.config.ts";
const base={tipo:"catalogo",faixaProdutos:50,faixaFotos:5};
const high={tipo:"loja",faixaProdutos:500,faixaFotos:10,videoHospedagem:30,videoViews:10000};
const usage={products:0,maxPhotosOnProduct:0,videos:0,views:0};
const request=(query,method="GET")=>new Request("https://app.example.test/api/billing/account?"+query,{method});
const url="personalizedQuote=loja.500.10.30.10000&priceVersion="+pricingConfig.version;

test("servidor recalcula cotação e divide contratos sem criar cobrança",async()=>{
  const result=personalizedQuoteResponse(request(url),true);
  assert.equal(result.status,200);
  assert.equal(result.headers.get("cache-control"),"no-store");
  const body=await result.json();
  assert.equal(body.previewOnly,true);
  assert.equal(body.plan.monthly_cents,2890);
  assert.equal(body.video.monthly_cents,3480);
  assert.equal(body.quote.total,6370);
  assert.equal(body.plan.sales_mode,"storefront");
  assert.equal(body.video.max_views_per_cycle,10000);
  assert.equal(preparePersonalizedQuote(base).video,null);
});
test("flag desligada, versão antiga, valores arbitrários e parâmetros duplicados são rejeitados",()=>{
  assert.equal(personalizedQuoteResponse(request(url),false).status,404);
  assert.equal(personalizedQuoteResponse(request(url.replace(pricingConfig.version,"old")),true).status,409);
  assert.equal(personalizedQuoteResponse(request(url+"&total=1"),true).status,400);
  assert.equal(personalizedQuoteResponse(request(url+"&priceVersion=old"),true).status,400);
  assert.equal(personalizedQuoteResponse(request(url.replace("30.10000","30.0")),true).status,400);
  assert.equal(personalizedQuoteResponse(request(url,"POST"),true).status,405);
  assert.throws(()=>preparePersonalizedQuote({...base,total:1}));
});
test("redução informa exatamente uso excedente e preserva preço histórico",()=>{
  const current=preparePersonalizedQuote(high).plan;
  const target=preparePersonalizedQuote(base).plan;
  assert.deepEqual(assessPlanChange(current,target,{...usage,products:620,maxPhotosOnProduct:12}),{
    timing:"blocked",blocked:[{resource:"products",current:620,limit:50,remove:570},{resource:"maxPhotosOnProduct",current:12,limit:5,remove:7}]
  });
  assert.equal(assessPlanChange(current,target,usage).timing,"next_cycle");
  assert.equal(assessPlanChange(target,current,usage).timing,"after_payment");
  assert.equal(assessPlanChange({...target,monthly_cents:500},target,usage).timing,"after_payment");
  assert.equal(assessPlanChange(target,target,usage).timing,"unchanged");
  assert.throws(()=>assessPlanChange(current,target,{...usage,products:-1}),/conciliado/);
});
test("vídeos separados, cancelamento no fim do ciclo e avisos de uso",()=>{
  const current=preparePersonalizedQuote(high).video;
  const lower=preparePersonalizedQuote({...base,videoHospedagem:10,videoViews:3000}).video;
  assert.equal(assessVideoChange(null,current,usage).timing,"after_payment");
  assert.equal(assessVideoChange(current,lower,{...usage,videos:20}).timing,"blocked");
  assert.equal(assessVideoChange(current,lower,usage).timing,"next_cycle");
  assert.equal(assessVideoChange(current,null,{...usage,videos:30,views:10000}).timing,"next_cycle");
  assert.equal(usageStatus(79,100),"normal");
  assert.equal(usageStatus(80,100),"warning");
  assert.equal(usageStatus(100,100),"limit");
  assert.equal(usageStatus(101,100),"limit");
});

test("novas faixas são calculadas pelo servidor e preservam preços anteriores",()=>{
 const first=preparePersonalizedQuote({...base,faixaFotos:50}).plan;
 const second=preparePersonalizedQuote({...base,faixaFotos:100}).plan;
 assert.equal(first.monthly_cents,2990);assert.equal(second.monthly_cents,3890);
 assert.equal(second.max_photos_per_product,100);
 assert.equal(second.price_table_version,pricingConfig.version);
 assert.equal(preparePersonalizedQuote({...base,tipo:"loja",faixaFotos:100}).plan.monthly_cents,4390);
});
