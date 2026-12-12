const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const base="http://127.0.0.1:4197";
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4197","--strictPort"],{env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"ignore"});
(async()=>{
 for(let i=0;i<100;i++){if(await fetch(base).then(r=>r.ok,()=>false))break;if(i===99||server.exitCode!==null)throw Error("Servidor indisponível");await new Promise(r=>setTimeout(r,250));}
 const browser=await chromium.launch();
 try{
  for(const width of (process.env.EVA_VIEWPORTS ? process.env.EVA_VIEWPORTS.split(',').map(Number).filter(w=>[390,768,1440,1920].includes(w)) : [390,1440])){
   const page=await browser.newPage({viewport:{width,height:1000},reducedMotion:"reduce"});
   const user={id:"demo-user",aud:"authenticated",email:"demo@example.test",user_metadata:{full_name:"Teste Loja"}};
   await page.addInitScript(u=>localStorage.setItem("sb-vitrina-test-auth-token",JSON.stringify({access_token:"test-token",token_type:"bearer",refresh_token:"test",expires_at:Math.floor(Date.now()/1000)+3600,user:u})),user);
   const overview={store:{id:"demo-shop",slug:"demo-shop",mode:"catalog",onboardingStep:6},subscription:null,pendingCharge:null,charges:[],sandbox:true,plans:[{id:"catalog",title:"Catálogo",detail:"Venda por WhatsApp",monthlyCents:500,available:true,features:[]},{id:"storefront",title:"Loja Virtual",detail:"Checkout",monthlyCents:null,available:false,features:[]}],personalized:{terms:null,scheduled:null,trial:null,trialAvailable:true,canSelect:true,usage:null}};
   await page.route("https://vitrina-test.supabase.co/**",route=>{
     const key=new URL(route.request().url()).pathname.split("/").at(-1);
     if(key==="control_account_allowed")return route.fulfill({json:true});
     return route.fulfill({json:key==="stores"?[{id:"demo-shop",slug:"demo-shop",draft:{name:"Loja Teste"},sales_mode:"catalog",onboarding_step:overview.store.onboardingStep}]:key==="merchant_paid_access"?!!overview.personalized.trial?.active:key==="subscriptions"?[]:false});
   });
   const requests=[];
   await page.route("**/api/billing/account**",route=>route.fulfill({json:overview}));
   await page.route("**/api/billing/start",route=>{
     const body=route.request().postDataJSON();requests.push(body);assert.equal(body.slug,"demo-shop");
     if(body.action==="startTrial"){
       assert.equal(body.selection,"catalogo.150.5.0.0");assert.equal(body.expectedTotalCents,1790);assert.equal(body.billingName,"Teste Loja");assert.equal(body.cpfCnpj,"52998224725");assert.equal(body.confirmed,true);
       overview.subscription={status:"pending",paidUntil:null,monthlyCents:1790,hasProvider:true};
       overview.personalized={terms:{mode:"catalog",products:150,photos:5,monthlyCents:1790},scheduled:null,trial:{endsAt:new Date(Date.now()+30*86400000).toISOString(),firstDueOn:"2099-01-01",active:true,revoked:false,billingReady:true},trialAvailable:false,canSelect:false,usage:{products:1,photos:1}};
       return route.fulfill({json:{trial:{}}});
     }
     if(body.action==="upgradeTrial"){
       assert.equal(body.selection,"catalogo.500.5.0.0");assert.equal(body.expectedTotalCents,2090);
       overview.subscription.monthlyCents=2090;overview.personalized.terms.products=500;overview.personalized.terms.monthlyCents=2090;
       return route.fulfill({json:{trial:{}}});
     }
     if(body.action==="upgradePaid"){
       assert.equal(body.selection,"catalogo.1000.5.0.0");assert.equal(body.expectedTotalCents,2390);
       overview.personalized.scheduled={mode:"catalog",products:1000,photos:5,monthlyCents:2390,effectiveOn:"2099-02-01",status:"synced"};
       return route.fulfill({json:{scheduled:true}});
     }
     assert.equal(body.billingName,"Teste Loja");assert.ok(body.cpfCnpj);
     return route.fulfill({json:{message:"Teste de cobrança confirmado."}});
   });
   await page.goto(base+"/checkout");
   const card=page.locator("[data-plan-builder]");
   await page.locator('[data-plan-builder][data-ready="true"]').waitFor();
   if(process.env.EVA_VISUAL_DIR)await page.screenshot({path:process.env.EVA_VISUAL_DIR+"/contratacao-"+width+".png",fullPage:true});
   await card.getByText("51–150",{exact:true}).click();
   await card.getByRole("button",{name:"Confirmar seleção"}).click();
   await page.getByRole("heading",{name:"Confirme seus 30 dias grátis"}).waitFor();
   await page.getByLabel("Nome para faturamento").fill("Teste Loja");
   await page.getByLabel("CPF ou CNPJ fictício de teste").fill("52998224725");
   assert.equal(requests.length,0,"identificação não deve iniciar cobrança");
   await Promise.all([page.waitForURL("**/painel"),page.getByRole("button",{name:"Testar por 30 dias",exact:true}).click()]);
   await page.goto(base+"/checkout");
   await page.locator(".my-plan-state").getByText("Em cortesia").waitFor();
   assert.equal(await page.getByRole("button",{name:"Continuar para pagamento"}).count(),0);
   await page.getByRole("heading",{name:"Seu plano de teste"}).waitFor();
   assert.equal(await page.getByRole("button",{name:"Fazer upgrade"}).count(),0,"cortesia com mensalidade programada não permite upgrade antes do pagamento");
   overview.personalized.trial.active=false;overview.personalized.trial.endsAt=new Date(Date.now()-1000).toISOString();overview.store.onboardingStep=7;
   overview.pendingCharge={dueOn:"2099-01-01",status:"pending",amountCents:1790};
   await page.reload();
   await page.locator(".my-plan-state").getByText("Aguardando pagamento").waitFor();
   assert.equal(await page.getByRole("button",{name:"Continuar para pagamento"}).count(),0,"não duplicar cobrança programada");
   await page.getByRole("button",{name:"Ver mensalidade"}).waitFor();
   if(process.env.EVA_VISUAL_DIR)await page.screenshot({path:process.env.EVA_VISUAL_DIR+"/pagamento-"+width+".png",fullPage:true});
   overview.subscription={status:"active",paidUntil:"2099-01-31",monthlyCents:1790,hasProvider:true};
   overview.pendingCharge=null;
   await page.reload();
   await page.getByRole("button",{name:"Fazer upgrade"}).click();
   await page.locator('[data-plan-builder][data-ready="true"]').waitFor();
   const tier=card.getByText("501–1.000",{exact:true});
   await tier.click();
   assert.equal(await card.getByRole("radio",{name:"501–1.000",exact:true}).isChecked(),true);
   await card.getByRole("button",{name:"Confirmar seleção"}).click();
   await page.getByRole("button",{name:"Confirmar upgrade",exact:true}).click();
   await page.getByRole("heading",{name:"Upgrade programado"}).waitFor();
   assert.equal(requests.length,2);assert.equal(new URL(page.url()).pathname,"/checkout");
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
   if(process.env.EVA_VISUAL_DIR)await page.screenshot({path:process.env.EVA_VISUAL_DIR+"/plano-ativo-"+width+".png",fullPage:true});
   console.log(width+"px: cortesia identificada, redirecionamento, cobrança programada, bloqueio de upgrade prematuro e upgrade pago aprovados (mock).");
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.kill());
