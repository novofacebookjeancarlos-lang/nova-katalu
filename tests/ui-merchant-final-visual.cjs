const {chromium,webkit}=require("playwright");
const axe=require("axe-core");
const assert=require("node:assert/strict");
const {auditLoadedMerchantCss,installMerchantBootAudit}=require("./merchant-visual-isolation.cjs");
const fs=require("node:fs");
const path=require("node:path");
const {spawn}=require("node:child_process");

const port=Number(process.env.MIGUEL_VISUAL_PORT||4266);
const origin="http://127.0.0.1:"+port;
const output=process.env.MIGUEL_VISUAL_DIR||"artifacts/miguel/after";
const baseline=process.env.MIGUEL_VISUAL_BASELINE==="1";
const widths=process.env.EVA_VIEWPORTS?process.env.EVA_VIEWPORTS.split(",").map(Number):baseline?[390,1440]:[390,768,1440,1920];
const mobileShellOnly=process.env.MOBILE_SHELL_ONLY==="1";
const marketplaceCapture=process.env.EVA_MARKETPLACE_CAPTURE==="1";
const modes=marketplaceCapture?["storefront"]:["catalog","storefront"];
const sections=["produtos","categorias","estoque","pedidos","clientes","faturamento","configuracao"];
const owner={id:"demo-user",email:"fixture@example.test",aud:"authenticated",email_confirmed_at:"2026-12-01T12:00:00Z"};
const storeId="00000000-0000-4000-8000-000000000031";
const subscriptionId="00000000-0000-4000-8000-000000000031";
const photo="/store-demos/moda-1-1.webp";
const secondPhoto="/store-demos/moda-1-2.webp";
const validId="00000000-0000-4000-8000-000000000045";

function makeFixtures(mode){
 const store={id:storeId,slug:"loja-fixture",owner_id:owner.id,onboarding_step:7,
  sales_mode:mode,suspended_at:null,draft:{name:"Vitrine de Teste",segment:"Moda",font:"moderno",layoutId:"classico",palette:undefined}};
 const products=[
  {id:"product-1",store_id:storeId,category_id:"category-1",name:"Camisa Linho Areia",
   description:"Produto de teste",price_cents:12990,sale_price_cents:null,cost_cents:3000,sku:"LINHO-P",barcode:null,
   photos:[photo],visible:true,variants:[{id:"variant-1",label:"P",stock:7,price_cents:null,photo:photo,sku:"LINHO-P",attributes:{Tamanho:"P"}},
     {id:"variant-2",label:"M",stock:0,price_cents:null,photo:secondPhoto,sku:"LINHO-M",attributes:{Tamanho:"M"}}]},
  {id:"product-2",store_id:storeId,category_id:"category-2",name:"Blusa Maré",
   description:"Produto de teste",price_cents:8490,sale_price_cents:null,cost_cents:2500,sku:"BLUSA-P",barcode:null,
   photos:[secondPhoto],visible:true,variants:[{id:"variant-3",label:"Único",stock:3,price_cents:null,photo:null,sku:"BLUSA",attributes:{}}]}
 ];
 const orders=[
  {id:"order-1",order_code:"1008",store_id:storeId,channel:"whatsapp",status:"requested",payment_status:"pending",buyer:"Carla Teste",
   buyer_phone:"62999999999",customer_id:"customer-1",total_cents:12990,created_at:"2026-12-04T10:00:00Z",
   confirmed_at:null,items:[{variant:"variant-1",name:"Camisa Linho Areia",label:"P",quantity:1,price_cents:12990,photo}]},
  {id:"order-2",order_code:"1009",store_id:storeId,channel:"online",status:"paid",payment_status:"paid",buyer:"João Exemplo",
   buyer_phone:null,customer_id:"customer-2",total_cents:8490,created_at:"2026-12-04T11:00:00Z",
   confirmed_at:"2026-12-04T11:30:00Z",items:[{variant:"variant-3",name:"Blusa Maré",label:"Único",quantity:1,price_cents:8490,photo:secondPhoto}]}
 ];
 const customers=[
  {id:"customer-1",store_id:storeId,name:"Carla Teste",phone:"62999999999",email:"carla@example.test"},
  {id:"customer-2",store_id:storeId,name:"João Exemplo",phone:null,email:"joao@example.test"}
 ];
 const offers=[
  {code:"expansion.products.plus100",name:"Pacote +100 produtos",kind:"expansion",mode:"any",products:100,photosPerProduct:0,service:null,dependencies:[],maxQuantity:20,offerId:validId,version:"1",monthlyUnitCents:499,state:"available",private:false},
  {code:"expansion.photos.plus5",name:"Pacote +5 fotos por produto",kind:"expansion",mode:"any",products:0,photosPerProduct:5,service:null,dependencies:[],maxQuantity:20,offerId:null,version:null,monthlyUnitCents:null,state:"unpriced",private:false},
  ...[["addon.custom_domain","Domínio personalizado","custom_domain"],["addon.google_shopping","Google Shopping","google_shopping"],["addon.bling","Bling","bling"],["addon.tiktok_shop","TikTok Shop","tiktok_shop"]].map(([code,name,service])=>
   ({code,name,kind:"addon",mode:"any",products:0,photosPerProduct:0,service,dependencies:[],maxQuantity:1,offerId:null,version:null,monthlyUnitCents:null,state:"unpriced",private:false})),
  {code:"service.ai.usage",name:"Uso de IA",kind:"consumption",mode:"any",products:0,photosPerProduct:0,service:"ai_usage",dependencies:[],maxQuantity:100,offerId:null,version:null,monthlyUnitCents:null,state:"unpriced",private:false}
 ];
 const commercial={allowed:true,panelAllowed:true,publicAllowed:true,reason:"paid",source:"paid",mode,
  subscriptionId,monthlyTotalCents:1990,productsUsed:products.length,limits:{products:100,photos_per_product:5},
  services:[],activeItems:[{code:mode==="catalog"?"plan.catalog.base":"plan.storefront.base",kind:"base",quantity:1,priceVersion:"1",monthlyUnitCents:1990}],nextDueOn:"2099-01-15",activeUntilExclusive:"2099-01-16",projectedItems:[],pendingOperations:[]};
 const finance={subscriptionId,currentMonthlyCents:1990,futureMonthlyCents:1990,projectedMonthlyCents:1990,
  nextDueOn:"2099-01-15",financialStatus:"active",syncReview:false,recurrencePending:false,
  cancellation:null,operations:[],invoices:[{payment_id:"pay_demo_real",provider_status:"RECEIVED",result:"applied",amount_cents:1990,refund_done_cents:0,due_on:"2026-12-06",lines:[{offerCode:"plan.storefront.base",quantity:1,allocatedCents:1990}]}]};
 return {store,products,orders,customers,offers,commercial,finance,
  stores:[store],categories:[{id:"category-1",name:"Camisas"},{id:"category-2",name:"Blusas"},{id:"category-3",name:"Acessórios sem foto"}],
  stock_adjustments:[{id:"adj1",variant_id:"variant-1",delta:2,balance:7,reason:"Reposição",created_at:"2026-12-04T10:00:00Z"}],
  subscriptions:[{store_id:storeId,status:"active",paid_until:"2099-01-15"}],
  catalog_expenses:[{id:"expense-1",description:"Embalagens",amount_cents:15000,due_date:"2099-01-10",paid_date:null}],
  catalog_finance_summary:{revenue_cents:21480,sale_count:2,paid_expenses_cents:4500,open_cents:15000,overdue_cents:0},
  sales_margin:[{channel:"whatsapp",order_count:1,total_cents:12990,gross_margin_cents:9990,missing_cost_count:0},
    {channel:"online",order_count:1,total_cents:8490,gross_margin_cents:5990,missing_cost_count:0}],
  merchant_overview_summary:{orders:2,pending:1,sold:1,revenue:8490,products:2,visible:2,categories:3,
   daily:[],recent:orders,featured:products.map(product=>({id:product.id,name:product.name,photo:product.photos[0]}))},
  merchant_product_page:products,
  merchant_plan_limits:{maxProducts:100,maxPhotos:5,productCount:2},
  control_account_allowed:true,merchant_paid_access:true};
}
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port",String(port),"--strictPort"],{
 env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"inherit"
});
async function waitForServer(){
 for(let n=0;n<110&&server.exitCode===null;n++){
  if(await fetch(origin).then(r=>r.ok,()=>false))return;
  await new Promise(ok=>setTimeout(ok,250));
 }
 throw Error("Vite não iniciou");
}
async function screenshot(page,name){
 await page.evaluate(()=>document.fonts.ready);
 await page.screenshot({path:path.join(output,name+".png"),animations:"disabled",timeout:30000});
}
function routeFixtures(page,fixture){
 return page.route("https://vitrina-test.supabase.co/**",route=>{
  const url=new URL(route.request().url());
  const key=url.pathname.split("/").at(-1);
  return route.fulfill({json:fixture[key]??[]});
 });
}
// All independent cases run; the final assertion is mandatory, including every failure.
const failures=[];
function recordFailure(width,stage,detail){
 const failure={width,stage,...detail};failures.push(failure);
 console.error("VISUAL_FAILURE",JSON.stringify(failure));
}
function recordViolations(width,stage,violations){
 console.log("VISUAL_AXE",JSON.stringify({width,stage,violations}));
 if(violations.length)recordFailure(width,stage,{violations});
}
async function collectCase(width,stage,run){
 try{await run();}catch(error){recordFailure(width,stage,{error:String(error.stack||error)});}
}
async function chooseAppearance(page,width,label){
 if(width<1024){await page.locator(".pt-editor-group-trigger").click();await page.getByRole("dialog",{name:"Seções de aparência"}).getByRole("button",{name:new RegExp("^"+label)}).click();}
 else await page.getByRole("navigation",{name:"Seções de aparência",exact:true}).getByRole("button",{name:new RegExp("^"+label)}).click();
}
async function assertScreenshot(page,section,mode,width){
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,"overflow "+section+" "+mode+" "+width);
 if(section==="produtos"){await page.getByRole("table",{name:"Lista de produtos"}).waitFor();assert.ok(await page.locator(".pt-entity-thumb img").count()>=2,"products display genuine images");}
 if(section==="categorias"){
  await page.locator(".pt-entity").first().waitFor();
  await page.locator(".pt-entity-thumb img").nth(1).waitFor();
  assert.equal(await page.locator(".pt-entity-thumb img").count(),2,"foto de produto da categoria para cada categoria com produto");
  assert.equal(await page.getByRole("button",{name:"Gerenciar Camisas",exact:true}).count(),1);
  const actions=page.locator('summary.pt-action-trigger[aria-label^="Gerenciar "]');
  assert.equal(await actions.count(),3,"uma ação de gerenciamento por categoria");
  const actionGeometry=await actions.evaluateAll(buttons=>buttons.map(button=>{
   const label=button.querySelector("span"),range=document.createRange();
   if(!label)throw Error("Gerenciar label missing");
   range.selectNodeContents(label);
   const rects=[...range.getClientRects()].filter(r=>r.width>0&&r.height>0);
   const box=button.getBoundingClientRect();
   return {text:label.textContent,lines:rects.length,fits:rects.every(r=>r.left>=box.left-1&&r.right<=box.right+1&&r.top>=box.top-1&&r.bottom<=box.bottom+1),width:box.width,height:box.height};
  }));
  assert.ok(actionGeometry.every(x=>x.text==="•••"&&x.lines===1&&x.fits&&x.width>=44&&x.height>=40), "Gerenciar deve caber em uma linha: "+JSON.stringify(actionGeometry));
  console.log("CATEGORY_ACTION_GEOMETRY",width,mode,JSON.stringify(actionGeometry));
  assert.equal(await page.locator('.pt-entity-thumb svg').count(),1,"categoria sem foto tem ícone fallback");
 }
 if(section==="estoque"){
  const current=page.getByRole("table",{name:"Saldos por variação",exact:true});await current.waitFor();
  assert.ok(await current.locator(".pt-entity-thumb img").count()>=2,"imagens de variações");
  assert.ok(await current.locator(".pt-entity-copy strong").count()>=2,"nome separado da variação");
  assert.ok(await current.locator(".pt-entity-caption").count()>=2,"descrições das variações");
 }
 if(section==="clientes"){
  await page.getByRole("region",{name:"Tabela de clientes"}).waitFor();
  assert.equal(await page.locator(".pt-entity-thumb").count(),2);
  assert.equal(await page.getByRole("button",{name:"Gerenciar Carla Teste",exact:true}).count(),1);
 }
 if(section==="faturamento"){
  await page.locator(".pt-stat-grid").first().waitFor();
  assert.equal(await page.locator(".pt-stat-tile small").count(),mode==="catalog"?6:4);
  const cards=await page.locator(".pt-stat-tile").evaluateAll(nodes=>nodes.map(n=>({
   padding:getComputedStyle(n).padding,rows:getComputedStyle(n).gridTemplateRows,rect:n.getBoundingClientRect().height
  })));
  assert.equal(new Set(cards.map(x=>x.padding)).size,1,"metric padding consistente");
  assert.ok(cards.every(x=>x.rect>=100),"cards finança legíveis");
  if(mode==="catalog"){await page.getByRole("button",{name:"Nova despesa"}).waitFor();await page.getByRole("button",{name:"Todo o período"}).waitFor();}
 }
 if(section==="upgrades"){
  await page.locator(".commercial-turbine-item").first().waitFor();
  if(process.env.MIGUEL_CORE_BEFORE==="1"){
   assert.ok(await page.locator(".commercial-turbine-item").count()>=7,"ofertas do fixture anterior");
   assert.ok(await page.locator(".commercial-resource-visual").count()>=7);
   assert.equal(await page.locator(".commercial-resource-visual img").count(),3,"assets da versão anterior");
   assert.ok(await page.locator(".commercial-resource-price[data-configured=false]").count()>=5);
  }else{
   assert.equal(await page.locator(".commercial-turbine-item").count(),2,"somente dois pacotes de capacidade");
   assert.equal(await page.locator(".commercial-resource-visual").count(),2);
   assert.equal(await page.locator(".commercial-resource-visual img").count(),0,"nenhum conector opcional");
   assert.equal(await page.locator(".commercial-resource-price[data-configured=false]").count(),1,"fixture de expansão sem preço");
   assert.equal(await page.getByRole("heading",{name:"Pacote +100 produtos",exact:true}).count(),1);
   assert.equal(await page.getByRole("heading",{name:"Pacote +5 fotos por produto",exact:true}).count(),1);
  }
  assert.ok(await page.getByRole("button",{name:/Alterar quantidade/}).count()>=1);
 }
 if(section==="configuracao"){
  await page.locator(".sc-editor").waitFor();
  await chooseAppearance(page,width,"Tipografia e estilo");
  assert.equal(await page.locator('input[name="storefront-font"]').count(),12);
  await chooseAppearance(page,width,"Página inicial");
  const choices=page.locator(".pt-editor-column-option");
  assert.equal(await choices.count(),5);
  const labels=await choices.locator("input").evaluateAll(nodes=>nodes.map(n=>n.getAttribute("aria-label")));
  assert.deepEqual(labels,["1 coluna","2 colunas","3 colunas","4 colunas","5 colunas"]);
  await page.getByRole("button",{name:"Desktop",exact:true}).click();
  for(const columns of [1,2,3,4,5]){
   await choices.nth(columns-1).click();
   assert.equal(await choices.nth(columns-1).locator("input").isChecked(),true);
   const grid=page.locator('[slot="public-preview"] :is(.seg-grid,.catalog-product-grid)').first();
   await grid.waitFor();
   await page.waitForFunction(n=>{const el=document.querySelector('[slot="public-preview"] :is(.seg-grid,.catalog-product-grid)');return el&&getComputedStyle(el).gridTemplateColumns.split(/\s+/).length===n;},columns);
   assert.ok(await choices.nth(columns-1).evaluate(el=>el.getBoundingClientRect().height>=44),"column control target");
  }
  // The selected column count must survive schema parsing and storefront
  // rendering resolution; a dropdown alone would be a false-positive.
  const effective=await page.evaluate(async()=>{
   const {resolveStorefront}=await import("/src/features/storefront/config/resolve.ts");
   const base={id:"demo",slug:"demo",sales_mode:"catalog",products:[],
    theme:{name:"Teste",layoutId:"classico",settingsByLayout:{classico:{columns:5}}}};
   const five=resolveStorefront(base).columns;
   const one=resolveStorefront({...base,theme:{...base.theme,settingsByLayout:{classico:{columns:1}}}}).columns;
   return {one,five};
  });
  assert.deepEqual(effective,{one:1,five:5},"A vitrine deve realmente renderizar 1 a 5 colunas");
  const publish=page.getByRole("button",{name:"Publicar alterações"});
  assert.equal(await publish.isVisible(),true);
  const bg=await publish.evaluate(el=>getComputedStyle(el).backgroundColor);
  assert.notEqual(bg,"rgba(0, 0, 0, 0)","publicar precisa ter CTA visível");
 }
 {
  // Audit every rendered merchant section in every requested viewport, not only 390/1440.
  await page.evaluate(()=>document.fonts.ready);
  await page.addScriptTag({content:axe.source});
  const violations=await page.evaluate(async()=>{
   const audit=await axe.run(document.body,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}});
   return audit.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}));
  });
  recordViolations(width,mode+"-"+section,violations);
 }
}
(async()=>{
 await waitForServer();fs.mkdirSync(output,{recursive:true});
 const engine=mobileShellOnly&&process.env.MOBILE_BROWSER==="webkit"?webkit:chromium;
 const browser=await engine.launch(engine===chromium?{executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:["--disable-gpu"]}:{});
 try{
  for(const width of widths){
   for(const mode of modes){
    const fixture=makeFixtures(mode);
    const page=await browser.newPage({viewport:{width,height:mobileShellOnly&&width===844?390:mobileShellOnly?Math.max(640,width):1000},reducedMotion:"reduce",...(mobileShellOnly&&width<1024?{hasTouch:true,isMobile:true}:{})});
    try{
     await page.addInitScript(user=>localStorage.setItem("sb-vitrina-test-auth-token",JSON.stringify({
      access_token:"test-token",token_type:"bearer",refresh_token:"test",
      expires_at:Math.floor(Date.now()/1000)+3600,user
     })),owner);
     await routeFixtures(page,fixture);
     await page.route("**/api/commercial**",route=>{
      const uri=new URL(route.request().url());
      return route.fulfill({json:uri.searchParams.get("view")==="state"?{state:fixture.commercial}:{offers:fixture.offers}});
     });
     await page.route("**/api/billing/account**",route=>route.fulfill({json:new URL(route.request().url()).searchParams.get("domain")==="1"?{available:true,allowed:true,domain:null}:{finance:fixture.finance}}));
     await page.route("**/api/**",route=> /\/api\/(commercial|billing\/account)/.test(route.request().url())?route.fallback():route.fulfill({status:503,json:{message:"API não usada neste teste visual."}}));
     if(mobileShellOnly){
      await installMerchantBootAudit(page);
      await page.goto(origin+"/painel");
      const bottom=page.locator("[data-shell-bottom]");
      await bottom.waitFor({state:"attached"});
      const mobile=width<1024;
      if(!mobile){
       assert.equal(await bottom.isVisible(),false);
       const geometry=await page.evaluate(()=>{const shell=document.querySelector('.pt-shell[data-kind="merchant"]'),rail=document.querySelector("[data-shell-rail]"),main=document.querySelector("[data-shell-main]");return {display:getComputedStyle(shell).display,rail:rail.getBoundingClientRect().right,main:main.getBoundingClientRect().left};});
       assert.equal(geometry.display,"grid","Desktop shell must remain a grid");
       assert.ok(geometry.main>=geometry.rail-1,"Rail must not cover content "+JSON.stringify(geometry));
       await screenshot(page,mode+"-desktop-"+width);
       const rail=page.locator("[data-shell-rail]");
       await rail.getByRole("button",{name:"Produtos",exact:true}).click();
       await rail.getByRole("link",{name:"Produtos",exact:true}).click();
       await page.waitForURL(/secao=produtos/);
       await page.getByRole("heading",{name:"Produtos",exact:true}).waitFor();
       const css=await auditLoadedMerchantCss(page);
       console.log("DESKTOP_SPA_CSS",JSON.stringify({width,mode,...css}));
       if(!css.nodes||css.changed.length)recordFailure(width,mode+"-desktop-spa-css",{changes:css.changed.slice(0,12)});
       await page.goBack();await page.waitForURL(url=>!url.searchParams.has("secao"));
       await page.getByRole("heading",{name:"Visão geral",exact:true}).waitFor();
       continue;
      }
      const products=bottom.getByRole("link",{name:"Produtos",exact:true});
      await products.waitFor({timeout:15000});
      assert.equal(await bottom.locator("[data-shell-tab]").count(),5);
      const tabGeometry=await bottom.locator("[data-shell-tab]").evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect(),span=el.querySelector("span");const range=document.createRange();range.selectNodeContents(span);return {width:r.width,height:r.height,lines:range.getClientRects().length,overflow:span.scrollWidth>r.width};}));
      assert.ok(tabGeometry.every(t=>t.height>=44&&t.width>=44&&t.lines===1&&!t.overflow),JSON.stringify(tabGeometry));
      assert.equal(await bottom.locator("[data-active=true]").count(),1);
      await products.click();
      await page.getByRole("heading",{name:"Produtos",exact:true}).first().waitFor();
      assert.equal(await products.getAttribute("data-active"),"true");
      await screenshot(page,mode+"-produtos-"+width);
      await page.locator("[data-shell-header]").screenshot({path:path.join(output,mode+"-cabecalho-"+width+".png")});
      await bottom.screenshot({path:path.join(output,mode+"-menu-inferior-"+width+".png")});
      const input=page.locator('[data-shell-main] input[type="search"]').first();
      await input.focus();
      await bottom.waitFor({state:"hidden"});
      const originalViewport=page.viewportSize();
      await page.setViewportSize({width,height:Math.max(250,originalViewport.height-280)});
      await input.scrollIntoViewIfNeeded();
      await bottom.waitFor({state:"hidden"});
      assert.equal(await page.locator("[data-shell-main]").evaluate(el=>parseFloat(getComputedStyle(el).paddingBottom)),0,"sem espaço reservado para barra durante digitação");
      const focusGeometry=await input.evaluate(el=>{const r=el.getBoundingClientRect(),h=document.querySelector("[data-shell-header]").getBoundingClientRect();return {top:r.top,bottom:r.bottom,headerBottom:h.bottom,viewport:innerHeight};});
      assert.ok(focusGeometry.top>=focusGeometry.headerBottom-1&&focusGeometry.bottom<=focusGeometry.viewport+1,JSON.stringify(focusGeometry));
      await screenshot(page,mode+"-teclado-simulado-"+width);
      await input.blur();
      await page.setViewportSize(originalViewport);
      await bottom.waitFor({state:"visible"});
      await bottom.getByRole("button",{name:"Mais opções"}).click();
      const dialog=page.getByRole("dialog",{name:"Navegação da loja"});
      await dialog.waitFor();
      const modalCss=await auditLoadedMerchantCss(page);
      console.log("SPA_MODAL_CSS",JSON.stringify({width,mode,...modalCss}));
      if(!modalCss.nodes||modalCss.changed.length)recordFailure(width,mode+"-modal-css",{changes:modalCss.changed.slice(0,12)});
      assert.equal(await dialog.getByRole("link",{name:"Suporte da Katáluu pelo WhatsApp"}).count(),1);
      await screenshot(page,mode+"-mais-"+width);
      await dialog.getByRole("button",{name:"Fechar menu"}).click();
      await dialog.waitFor({state:"hidden"});
      assert.equal(await bottom.getByRole("button",{name:"Mais opções"}).evaluate(el=>document.activeElement===el),true);
      await bottom.getByRole("link",{name:"Pedidos",exact:true}).click();
      await page.waitForURL(/secao=pedidos/);
      const spaCss=await auditLoadedMerchantCss(page);
      console.log("SPA_CSS",JSON.stringify({width,mode,...spaCss}));
      if(!spaCss.nodes||spaCss.changed.length)recordFailure(width,mode+"-spa-css",{changes:spaCss.changed.slice(0,12)});
      await page.goBack();
      await products.waitFor();await page.waitForFunction(()=>document.querySelector('[data-shell-bottom] a[data-active="true"]')?.textContent?.includes("Produtos"));
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      const geometry=await page.evaluate(()=>{const main=document.querySelector("[data-shell-main]"),nav=document.querySelector("[data-shell-bottom]");return {padding:parseFloat(getComputedStyle(main).paddingBottom),height:nav.getBoundingClientRect().height,bottom:nav.getBoundingClientRect().bottom,viewport:innerHeight};});
      assert.ok(geometry.padding>=geometry.height+(geometry.viewport-geometry.bottom)-1&&geometry.bottom<geometry.viewport&&geometry.bottom>=geometry.viewport-48,JSON.stringify(geometry));
      await page.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:"instant"}));
      const lastAction=await page.locator("[data-shell-main]").evaluate(el=>{const nav=document.querySelector("[data-shell-bottom]").getBoundingClientRect();const bounds=el.getBoundingClientRect();return {bottom:bounds.bottom-parseFloat(getComputedStyle(el).paddingBottom),navTop:nav.top};});
      assert.ok(lastAction.bottom<=lastAction.navTop+1,JSON.stringify(lastAction));
      await page.goto(origin+"/conta");await page.getByRole("heading",{name:"Minha conta",exact:true}).first().waitFor();
      assert.equal(await bottom.getByRole("link",{name:"Conta",exact:true}).getAttribute("data-active"),"true");
      await screenshot(page,mode+"-conta-"+width);
      console.log("MOBILE_SHELL_PASS",process.env.MOBILE_BROWSER||"chromium",width,mode);
      continue;
     }
     if(marketplaceCapture){
      // Explicit additional journey; normal baseline and merchant coverage stay unchanged.
      const {checkMarketplaceStandby}=require("./marketplace-ui-fixture.cjs");
      await checkMarketplaceStandby(page,origin,width);
      console.log("MARKETPLACE_UI",width,"OK");
      continue;
     }
     if (!baseline && width === 390 && mode === "storefront") {
      const {checkCategoriesDuringProductLoad}=require("./merchant-loading-ui-fixture.cjs");
      await checkCategoriesDuringProductLoad(page,fixture,origin);
     }
     for(const section of sections){
      await collectCase(width,mode+"-"+section,async()=>{
      await page.goto(origin+"/painel?secao="+section,{waitUntil:"domcontentloaded"});
      await page.locator(".pt-shell[data-kind=merchant]").waitFor();
      await page.waitForFunction(()=>document.querySelector('[data-workspace-loading="false"]')!==null);
      if(section==="produtos")await page.locator(".ui-data-row").filter({hasText:"Camisa Linho Areia"}).waitFor();
      if(section==="categorias")await page.getByText("Camisas",{exact:true}).first().waitFor();
      if(section==="estoque")await page.getByText("Saldos por variação").first().waitFor();
      if(section==="pedidos")await page.getByRole("button",{name:/Ver pedido de Carla Teste/}).waitFor();
      if(section==="clientes")await page.getByText("Carla Teste",{exact:true}).first().waitFor();
      if(section==="faturamento")await page.locator(baseline?".finance-metrics":".pt-stat-grid").first().waitFor();
      if(section==="upgrades")await page.locator(".commercial-turbine-item").first().waitFor();
      if(section==="configuracao"){if(baseline)await page.getByText("Par de fontes",{exact:true}).waitFor();else await page.getByRole("group",{name:"Layout da vitrine",exact:true}).waitFor();}
      if(!baseline)await assertScreenshot(page,section,mode,width);
      await screenshot(page,mode+"-"+section+"-"+width);
      if(!baseline&&section==="categorias"){
       const manage=page.getByRole("button",{name:"Gerenciar Camisas",exact:true});
       await manage.click();
       await page.getByRole("button",{name:"Editar",exact:true}).waitFor();
       await page.getByRole("button",{name:"Excluir",exact:true}).waitFor();
       await page.keyboard.press("Escape");
       await page.getByRole("button",{name:"Editar",exact:true}).waitFor({state:"hidden"});
      }
      if(section==="pedidos"){
       await page.getByRole("button",{name:/Ver pedido de Carla Teste/}).click();
       if(baseline)await page.locator(".order-line-items").waitFor();
       else{const items=page.getByRole("dialog").locator("section.ui-card").filter({has:page.getByRole("heading",{name:/^Itens do pedido/})});await items.waitFor();assert.equal(await items.locator(".pt-entity-thumb img").count(),1,"miniatura nos itens de pedido");}
       await screenshot(page,mode+"-pedido-itens-"+width);
      }
      if(section==="configuracao"){
       if(baseline)await page.locator("#edit-style").scrollIntoViewIfNeeded();else await chooseAppearance(page,width,"Tipografia e estilo");
       await screenshot(page,mode+"-fontes-"+width);
       if(baseline)await page.getByText("Configurações deste layout",{exact:true}).scrollIntoViewIfNeeded();else await chooseAppearance(page,width,"Página inicial");
       await screenshot(page,mode+"-colunas-"+width);
      }
      console.log((baseline?"BEFORE":"AFTER"),width,mode,section,"coletado");
      });
     }
     if(!baseline){
      const domainLink=page.locator('a[aria-label="Domínio próprio"]').first();
      assert.match(await domainLink.getAttribute("href"),/secao=dominio/);
      if(width>=1440){
       await domainLink.click({timeout:5000});
       await page.locator('input[name="hostname"]').waitFor({timeout:8000});
      }
      for(const legacy of ["/checkout","/painel?secao=upgrades","/painel?secao=dominio"]){
       await page.goto(origin+legacy,{waitUntil:"domcontentloaded"});
       // Verify the rendered store identity, including the closed mobile disclosure.
       await page.locator(".pt-shell[data-kind=merchant]").waitFor();
       const mobileActions=page.locator("details[data-shell-mobile-actions]");
       const visibleLicense=page.getByText("Licença ativa",{exact:true}).filter({visible:true});
       const mobile=await mobileActions.isVisible();
       if(mobile){
        assert.equal(await mobileActions.getAttribute("open"),null,"mobile actions start closed");
        assert.equal(await visibleLicense.count(),0,"no duplicate license outside closed mobile actions");
        await mobileActions.locator("summary").click();
        assert.notEqual(await mobileActions.getAttribute("open"),null,"mobile actions open");
        await mobileActions.locator(".merchant-identity").getByText("Licença ativa",{exact:true}).waitFor({state:"visible",timeout:15000});
       }else{
        await page.locator(".merchant-identity:visible").getByText("Licença ativa",{exact:true}).waitFor({state:"visible",timeout:15000});
       }
       assert.equal(await visibleLicense.count(),1,"exactly one visible active license");
       if(mobile){
        await mobileActions.locator("summary").click();
        assert.equal(await mobileActions.getAttribute("open"),null,"mobile actions close");
        assert.equal(await visibleLicense.count(),0,"license is hidden when mobile actions close");
       }
       if(legacy.endsWith("=dominio")){
        await page.locator('input[name="hostname"]').waitFor({timeout:8000});
        await page.getByRole("button",{name:"Conectar domínio",exact:true}).waitFor({timeout:8000});
        assert.doesNotMatch(await page.locator("body").innerText(),/plano|teste grátis|mensalidade/i);
        console.log("DOMAIN",width,mode,"OK");
       }
       assert.equal(await page.locator('a[href*="/checkout"],.commercial-turbine-item,.commercial-invoice').count(),0);
       assert.doesNotMatch(await page.locator("body").innerText(),/Meu plano|Turbine seu plano|Financeiro da assinatura/);
      }
     }
    }catch(error){recordFailure(width,mode+"-journey",{error:String(error.stack||error)});}finally{await page.close();}
   }
  }
  assert.deepEqual(failures,[],"Todas as verificações do lojista são obrigatórias");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.kill());
