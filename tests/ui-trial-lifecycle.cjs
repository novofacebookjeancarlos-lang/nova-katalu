const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const base="http://127.0.0.1:4197";
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4197","--strictPort"],{env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"ignore"});
(async()=>{
 for(let i=0;i<100;i++){if(await fetch(base).then(r=>r.ok,()=>false))break;if(i===99||server.exitCode!==null)throw Error("Servidor indisponível");await new Promise(r=>setTimeout(r,250));}
 const browser=await chromium.launch();
 try{
  for(const width of [390,1440]){
   const page=await browser.newPage({viewport:{width,height:1000},reducedMotion:"reduce"});
   const user={id:"demo-user",aud:"authenticated",email:"demo@example.test",user_metadata:{full_name:"Teste Loja"}};
   await page.addInitScript(u=>localStorage.setItem("sb-vitrina-test-auth-token",JSON.stringify({access_token:"test-token",token_type:"bearer",refresh_token:"test",expires_at:Math.floor(Date.now()/1000)+3600,user:u})),user);
   const overview={store:{id:"demo-shop",slug:"demo-shop",mode:"catalog",onboardingStep:6},subscription:null,pendingCharge:null,charges:[],sandbox:true,plans:[{id:"catalog",title:"Catálogo",detail:"Venda por WhatsApp",monthlyCents:1490,available:true,features:[]},{id:"storefront",title:"Loja Virtual",detail:"Checkout",monthlyCents:1990,available:true,features:[]}],personalized:{terms:null,scheduled:null,trial:null,trialAvailable:true,canSelect:true,usage:null,accessState:"legacy"}};
   await page.route("https://vitrina-test.supabase.co/**",route=>{
     const key=new URL(route.request().url()).pathname.split("/").at(-1);
     if(key==="control_account_allowed")return route.fulfill({json:overview.personalized.accessState!=="support_locked"});
     if(key==="merchant_billing_locked")return route.fulfill({json:overview.personalized.accessState==="support_locked"});
     return route.fulfill({json:key==="stores"?[{id:"demo-shop",slug:"demo-shop",draft:{name:"Loja Teste"},sales_mode:overview.store.mode,onboarding_step:overview.store.onboardingStep}]:key==="merchant_paid_access"?["trial","grace_public","grace_panel","current"].includes(overview.personalized.accessState):key==="subscriptions"?[]:key==="user"?user:[]});
   });
   const requests=[];
   await page.route("**/api/billing/account**",route=>route.fulfill({json:overview}));
   await page.route("**/api/billing/start",route=>{
     const body=route.request().postDataJSON();requests.push(body);assert.equal(body.slug,"demo-shop");
     assert.equal(body.action,"startTrial");assert.equal(body.selection,"loja.150.5.0.0");assert.equal(body.expectedTotalCents,2290);
     assert.equal(body.billingName,"Teste Loja");assert.equal(body.cpfCnpj,"12345678901");assert.equal(body.confirmed,true);
     overview.store.mode="storefront";overview.subscription={status:"pending",paidUntil:null,monthlyCents:2290,hasProvider:true};
     overview.personalized={terms:{mode:"storefront",products:150,photos:5,monthlyCents:2290},scheduled:null,trial:{endsAt:new Date(Date.now()+30*86400000).toISOString(),firstDueOn:"2099-01-01",active:true,billingReady:true,revoked:false},trialAvailable:false,canSelect:false,usage:{products:1,photos:1},accessState:"trial"};
     overview.pendingCharge={status:"pending",dueOn:"2099-01-01",amountCents:2290};overview.charges=[overview.pendingCharge];
     return route.fulfill({json:{trial:{active:true}}});
   });
   await page.goto(base+"/checkout");
   const card=page.locator("[data-plan-builder]");
   await page.locator('[data-plan-builder][data-ready="true"]').waitFor();
   await card.getByText("Loja virtual",{exact:true}).click();
   await card.getByText("51–150",{exact:true}).click();
   await card.getByRole("button",{name:"Confirmar seleção"}).click();
   await page.getByLabel("Nome para faturamento").fill("Teste Loja");
   await page.getByLabel("CPF ou CNPJ fictício de teste").fill("12345678901");
   await page.getByRole("button",{name:"Testar por 30 dias",exact:true}).click();
   await page.waitForURL("**/painel");assert.equal(requests.length,1);
   await page.goto(base+"/checkout");await page.locator(".my-plan-state").getByText("Em cortesia").waitFor();
   await page.getByText("R$ 22,90",{exact:true}).first().waitFor();
   assert.equal(await page.getByRole("button",{name:"Continuar para pagamento"}).count(),0);
   await page.getByRole("button",{name:"Ver mensalidade"}).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
   overview.personalized.trial.active=false;overview.personalized.accessState="grace_panel";
   await page.reload();await page.getByText("Sua vitrine está bloqueada.",{exact:false}).waitFor();
   await page.getByRole("button",{name:"Ver mensalidade"}).waitFor();
   overview.personalized.accessState="support_locked";await page.reload();
   await page.getByRole("heading",{name:"Painel bloqueado"}).waitFor();
   assert.equal(requests.length,1);
   await page.goto(base+"/painel");await page.getByRole("heading",{name:"Acesso bloqueado"}).waitFor();
   console.log(width+"px: adesão, redirecionamento, cobrança futura, limites e bloqueios (mock) aprovados.");
   overview.store.mode="catalog";overview.subscription={status:"active",paidUntil:"2099-01-01",monthlyCents:500,hasProvider:true};
   overview.personalized={terms:null,scheduled:null,trial:null,trialAvailable:false,canSelect:false,usage:{products:43,photos:71},accessState:"legacy"};
   overview.pendingCharge=null;overview.charges=[];
   await page.unroute("**/api/billing/start");
   await page.route("**/api/billing/start",route=>{
     const body=route.request().postDataJSON();requests.push(body);
     assert.equal(body.action,"upgradePaid");assert.equal(body.selection,"catalogo.50.100.0.0");
     assert.equal(body.expectedTotalCents,3890);assert.equal(body.priceVersion,"personalized-2026-12-03-v3");
     overview.personalized.scheduled={mode:"catalog",products:50,photos:100,monthlyCents:3890,effectiveOn:"2099-01-02",status:"synced"};
     return route.fulfill({json:{scheduled:true,monthlyCents:3890,effectiveOn:"2099-01-02"}});
   });
   await page.goto(base+"/checkout");
   await page.getByRole("button",{name:"Fazer upgrade"}).click();
   await page.locator('[data-plan-builder][data-ready="true"]').waitFor();
   assert.equal(await card.getByLabel("31–50",{exact:true}).isDisabled(),true);
   assert.equal(await card.getByLabel("51–100",{exact:true}).isChecked(),true);
   await card.locator("[data-plan-total]").getByText(/38,90/).waitFor();
   await card.getByRole("button",{name:"Confirmar seleção"}).click();
   await page.getByRole("button",{name:"Confirmar upgrade",exact:true}).click();
   await page.getByRole("heading",{name:"Upgrade programado"}).waitFor();
   assert.equal(requests.length,2);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
   console.log(width+"px: conta legada 43 produtos/71 fotos seleciona 100 fotos e agenda R$38,90 (mock).");
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.kill());
