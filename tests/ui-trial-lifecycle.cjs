const requestedWidths=process.env.EVA_VIEWPORTS?.split(',').map(Number)??[390,1440];
if(!requestedWidths.length||requestedWidths.some(w=>![390,768,1440,1920].includes(w)))throw Error('Invalid EVA_VIEWPORTS');
/** Legacy filename retained for CI compatibility; personalized-plan UI was revoked.
 * This test now covers the canonical contract-only initial subscription journey.
 * A quote or accepted operation MUST NOT be presented as paid entitlement. */
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const base = "http://127.0.0.1:4197";
const server = spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4197","--strictPort"],{
  env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"ignore",
});
const offer={code:"plan.catalog.base",name:"Catálogo",kind:"base",mode:"catalog",products:500,photosPerProduct:5,
 service:null,dependencies:[],maxQuantity:1,offerId:"11111111-1111-4111-8111-111111111111",
 version:"1",monthlyUnitCents:1490,state:"available",private:false};
const storefront={...offer,code:"plan.storefront.base",name:"Loja virtual",mode:"storefront",
 offerId:"22222222-2222-4222-8222-222222222222",monthlyUnitCents:1990};
const rights={allowed:false,panelAllowed:false,publicAllowed:false,reason:"not_contracted",source:"none",mode:null};
const user={id:"fixture-owner",aud:"authenticated",email:"fixture@example.test",email_confirmed_at:"2026-01-01T00:00:00Z",
 user_metadata:{full_name:"Pessoa de teste",signup_plan:"catalog"}};
async function ready(){for(let i=0;i<100;i++){
 if(await fetch(base).then(r=>r.ok,()=>false))return;
 if(server.exitCode!==null)break;
 await new Promise(r=>setTimeout(r,250));
}throw Error("Servidor local de checkout não iniciou.");}
(async()=>{
 await ready();const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
 try{for(const width of requestedWidths){for(const freeTrial of [false,true]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
  await page.addInitScript(u=>localStorage.setItem("sb-vitrina-test-auth-token",JSON.stringify({
   access_token:"test-token",refresh_token:"test",token_type:"bearer",expires_at:Math.floor(Date.now()/1000)+3600,user:u,
  })),user);
  await page.route("https://vitrina-test.supabase.co/**",route=>{
   const key=new URL(route.request().url()).pathname.split("/").at(-1);
   return route.fulfill({json:key==="control_account_allowed"?true:key==="stores"?[]:[]});
  });
  const sent=[];let trialActive=false,cancelled=false;
  const state=()=>{
   const accepted=sent.find(x=>x.action==="accept");
   if(!freeTrial)return rights;
   if(!accepted)return {...rights,trialEligible:true};
   const pendingOperations=[{operationId:accepted.operationId,kind:"initial",state:"reserved",scheduledFor:null,validUntil:null}];
   if(trialActive)return {...rights,allowed:true,panelAllowed:true,publicAllowed:true,source:"trial",reason:"active",mode:"catalog",limits:{products:500,photos_per_product:5},productsUsed:0,services:[],activeUntilExclusive:"2099-01-08",trialOffer:null,trialEligible:false,trialBilling:{operationId:accepted.operationId,dueOn:"2099-01-08",monthlyCents:1490,cancelled,canCancel:!cancelled},pendingOperations};
   return {...rights,pendingOperations,trialEligible:true,trialOffer:{operationId:accepted.operationId,days:7}};
  };
  await page.route("**/api/commercial**",route=>{
   const req=route.request(),url=new URL(req.url());
   if(req.method()==="GET")return route.fulfill({json:url.searchParams.get("view")==="state"?{state:state()}:{offers:[offer,storefront]}});
   const body=req.postDataJSON();sent.push(body);
   if(body.action==="quote"){
    assert.deepEqual(body.items,[{offerId:offer.offerId,quantity:1}],"browser requests only server offer identifiers");
    return route.fulfill({json:{quote:{quoteId:"33333333-3333-4333-8333-333333333333",quoteHash:"a".repeat(64),
      monthlyTotalCents:1490,currency:"BRL",mode:"catalog",expiresOn:"2099-01-01",
      items:[{offerId:offer.offerId,code:offer.code,version:"1",quantity:1,unitCents:1490,lineCents:1490,kind:"base"}]},terms:{quoteId:"33333333-3333-4333-8333-333333333333",operationKind:"initial",chargeCents:1490}}});
   }
   if(body.action==="accept"){
    assert.equal(body.confirmed,true);
    assert.equal(body.expectedHash,"a".repeat(64));
    assert.match(body.operationId,/^[0-9a-f-]{36}$/i);
    return route.fulfill({status:202,json:{finance:"awaiting_verified_provider_observation",accepted:{operationId:body.operationId,state:"pending"}}});
   }
   if(body.action==="trial"){
    assert.equal(freeTrial,true);assert.equal(body.confirmed,true);assert.equal(body.operationId,sent.find(x=>x.action==="accept").operationId);
    assert.equal(body.automaticBilling,true);assert.equal(body.billingName,"Pessoa de teste");assert.equal(body.cpfCnpj,"52998224725");trialActive=true;
    return route.fulfill({json:{trial:{trialId:"44444444-4444-4444-8444-444444444444",startsOn:"2099-01-01",endsExclusive:"2099-01-08",reused:false,paid:false},finance:"no_fake_payment_or_addon_subscription"}});
   }
   if(body.action==="cancelTrialBilling"){
    assert.equal(body.confirmed,true);assert.equal(body.operationId,sent.find(x=>x.action==="accept").operationId);cancelled=true;
    return route.fulfill({json:{cancelled:true}});
   }
   if(body.action==="payBundle"){
    assert.equal(body.operationId,sent.find(x=>x.action==="accept").operationId);
    assert.equal(body.billingName,"Pessoa de teste");
    assert.equal(body.cpfCnpj,"52998224725");
    return route.fulfill({json:{operationId:body.operationId,state:"pending",pix:{
     id:"pay_fixture",amountCents:1490,dueOn:"2099-01-01",expirationDate:"2099-01-01T00:00:00Z",
     encodedImage:"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X1xkAAAAASUVORK5CYII=",
     payload:"000201FIXTURE-NOT-PAYABLE"
    }}});
   }
   return route.fulfill({status:410,json:{message:"Fluxo antigo descontinuado."}});
  });
  await page.route("**/api/**",route=>route.request().url().includes("/api/commercial")?route.fallback():route.fulfill({status:503,json:{message:"Serviço indisponível no teste"}}));
  await page.goto(base+"/checkout");
  await page.getByRole("heading",{name:"Escolha como quer vender."}).waitFor();
  assert.equal(await page.locator("[data-plan-builder]").count(),0,"old personalized configurator cannot render");
  await page.getByRole("radio",{name:/Catálogo/}).check();
  await page.getByRole("button",{name:freeTrial?"Continuar para teste grátis":"Continuar",exact:true}).click();
  await page.getByRole("heading",{name:freeTrial?"Comece seus 7 dias grátis":"Confira seu pedido."}).waitFor();
  await page.getByText(/14,90/).first().waitFor();
  assert.equal(await page.getByText('Pagamento confirmado',{exact:true}).evaluateAll(elements => elements.filter(element => {
   const style=getComputedStyle(element);
   return style.display!=="none" && style.visibility!=="hidden" && element.getClientRects().length>0;
  }).length),0,"O usuário não pode ver uma confirmação de pagamento sem evidência financeira");
  if(freeTrial){
   assert.equal(await page.getByRole("button",{name:"Continuar para pagamento",exact:true}).count(),0);
   assert.equal(await page.getByRole("button",{name:"Gerar código Pix"}).count(),0);
   assert.equal(await page.getByRole("button",{name:"Começar teste grátis"}).isDisabled(),true);
   await page.getByLabel("Nome completo ou razão social").fill("Pessoa de teste");
   await page.getByLabel("CPF ou CNPJ").fill("52998224725");
   await page.getByRole("button",{name:"Começar teste grátis"}).click();
   await page.getByRole("link",{name:"Ir para o painel"}).waitFor();
   await page.getByText(/Você está no período de teste/).waitFor();
   assert.deepEqual(sent.map(x=>x.action),["quote","accept","trial"]);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
   assert.equal(await page.getByLabel("CPF ou CNPJ").count(),0);
   assert.equal(await page.getByRole("button",{name:"Gerar código Pix"}).count(),0);
   await page.getByRole("button",{name:"Cancelar cobrança futura",exact:true}).click();
   await page.getByRole("button",{name:"Confirmar cancelamento",exact:true}).click();
   await page.getByText(/A cobrança futura foi cancelada/).waitFor();
   assert.deepEqual(sent.map(x=>x.action),["quote","accept","trial","cancelTrialBilling"]);
   console.log(`${width}px: trial sem Pix antecipado, dados mínimos e cancelamento confirmado`);
   await page.close();continue;
  }
  await page.getByRole("button",{name:"Continuar para pagamento",exact:true}).click();
  await page.getByText(/Pedido recebido\. Sua assinatura ainda não está ativa/).waitFor();
  assert.equal(await page.getByRole("button",{name:"Continuar para pagamento",exact:true}).count(),0);
  assert.equal(await page.getByText('Pagamento confirmado',{exact:true}).evaluateAll(elements => elements.filter(element => {
   const style=getComputedStyle(element);
   return style.display!=="none" && style.visibility!=="hidden" && element.getClientRects().length>0;
  }).length),0,"O usuário não pode ver uma confirmação de pagamento sem evidência financeira");
  assert.equal(await page.getByText("Seu acesso está vigente").count(),0);
  assert.deepEqual(sent.map(x=>x.action),["quote","accept"]);
  assert.equal(await page.getByRole("button",{name:"Gerar código Pix"}).isDisabled(),true);
  assert.equal(await page.getByRole("button",{name:"Consultar pagamento"}).count(),1);
  await page.getByLabel("Nome completo ou razão social").fill("Pessoa de teste");
  await page.getByLabel("CPF ou CNPJ").fill("52998224725");
  const generate=page.getByRole("button",{name:"Gerar código Pix"});
  assert.equal(await generate.isEnabled(),true);
  await generate.click();
  await page.getByRole("heading",{name:"Pague com Pix"}).waitFor();
  await page.getByRole("button",{name:"Copiar código Pix"}).waitFor();
  assert.equal(await page.getByText("Total a pagar",{exact:true}).count(),1);
  assert.equal(await page.getByText("Seu acesso está vigente").count(),0);
  assert.deepEqual(sent.map(x=>x.action),["quote","accept","payBundle"]);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  console.log(`${width}px: contrato canônico, aceite idempotente pendente e nenhuma concessão sintética`);
  await page.close();
 }}}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.kill());
