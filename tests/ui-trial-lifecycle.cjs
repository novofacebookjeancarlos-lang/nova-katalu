// Canonical commercial UI regression: no legacy local tier price, trial action,
// second Asaas subscription or visual onboarding gate.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const base="http://127.0.0.1:4197";
const server=spawn(process.execPath,
 ["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4197","--strictPort"],
 {env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"ignore"});
const catalog=[
 {code:"plan.catalog.base",name:"Catálogo",kind:"base",mode:"catalog",
  offerId:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",monthlyUnitCents:1490,products:100,
  photosPerProduct:5,state:"available"},
 {code:"plan.storefront.base",name:"Loja virtual",kind:"base",mode:"storefront",
  offerId:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",monthlyUnitCents:1990,products:100,
  photosPerProduct:5,state:"available"},
 {code:"expansion.products.plus100",name:"Pacote +100 produtos",kind:"expansion",
  mode:"any",offerId:null,monthlyUnitCents:null,products:100,photosPerProduct:0,
  state:"unpriced"},
 {code:"expansion.photos.plus5",name:"Pacote +5 fotos por produto",kind:"expansion",
  mode:"any",offerId:null,monthlyUnitCents:null,products:0,photosPerProduct:5,
  state:"unpriced"},
];
(async()=>{
 for(let i=0;i<100;i++){
  if(await fetch(base).then(r=>r.ok,()=>false))break;
  if(i===99||server.exitCode!==null)throw Error("Servidor indisponível");
  await new Promise(r=>setTimeout(r,250));
 }
 const browser=await chromium.launch();
 try{
  for(const width of [390,1440]){
   const page=await browser.newPage({viewport:{width,height:1000},reducedMotion:"reduce"});
   const user={id:"demo-user",aud:"authenticated",email:"demo@example.test",
    email_confirmed_at:new Date().toISOString(),user_metadata:{full_name:"Teste Loja"}};
   await page.addInitScript(u=>localStorage.setItem("sb-vitrina-test-auth-token",JSON.stringify({
    access_token:"test-token",token_type:"bearer",refresh_token:"test",
    expires_at:Math.floor(Date.now()/1000)+3600,user:u})),user);
   await page.route("https://vitrina-test.supabase.co/**",route=>{
    const key=new URL(route.request().url()).pathname.split("/").at(-1);
    if(key==="control_account_allowed")return route.fulfill({json:true});
    if(key==="merchant_billing_locked")return route.fulfill({json:false});
    return route.fulfill({json:key==="stores"?[{id:"demo-shop",slug:"demo-shop",
      draft:{name:"Loja Teste"},sales_mode:"catalog",onboarding_step:1}]:
      key==="subscriptions"?[]:key==="user"?user:[]});
   });
   const overview={store:{id:"demo-shop",slug:"demo-shop",mode:"catalog",onboardingStep:1},
    subscription:null,pendingCharge:null,charges:[],sandbox:true,
    plans:catalog.filter(c=>c.kind==="base").map(c=>({
     id:c.mode,title:c.name,monthlyCents:c.monthlyUnitCents,available:true,
     detail:c.mode==="catalog"?"WhatsApp":"Checkout",features:[]})),
    personalized:{terms:null,scheduled:null,trial:null,trialAvailable:false,
     canSelect:true,usage:{products:0,photos:0},accessState:"unavailable"}};
   let oldStartCalled=0,catalogCalls=0;
   await page.route("**/api/billing/account**",route=>route.fulfill({json:overview}));
   await page.route("**/api/commercial?view=catalog",route=>{
    catalogCalls++;return route.fulfill({json:{offers:catalog}});
   });
   await page.route("**/api/billing/start",route=>{
    oldStartCalled++;return route.fulfill({status:410,json:{message:"Legacy retired"}});
   });
   await page.goto(base+"/checkout");
   const card=page.locator("[data-plan-builder]");
   await card.getByRole("heading",{name:"Escolha o plano base"}).waitFor();
   await card.locator("aside").getByText(/14,90/).waitFor();
   assert.equal(await card.getByText("100 produtos e 5 fotos por produto").count(),1);
   assert.equal(await card.getByText(/Preço não configurado/).count(),2);
   await card.getByText("Loja virtual",{exact:true}).first().click();
   await card.locator("aside").getByText(/19,90/).waitFor();
   assert.equal(await page.getByText(/Finalize a configuração básica para contratar/).count(),0);
   assert.equal(await card.getByRole("button",{name:"Confirmar seleção"}).count(),0);
   assert.equal(await page.getByRole("button",{name:"Testar por 30 dias"}).count(),0);
   assert.equal(oldStartCalled,0);
   assert.ok(catalogCalls>0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
   console.log(width+"px: preço oficial, expansões não precificadas e onboarding sem bloqueio visual: PASS");
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.kill());
