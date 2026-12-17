const {chromium,webkit}=require("playwright");
const axe=require("axe-core");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {spawn}=require("node:child_process");
const {productRequest,productDeleteRequest}=require("./fixtures/merchant-product-write-fixture.cjs");
const {productWriteJourney}=require("./merchant-product-write-journey.cjs");
const {operationRequest}=require("./fixtures/merchant-operations-write-fixture.cjs");
const {stockWriteJourney,orderWriteJourney}=require("./merchant-operations-write-journey.cjs");
const {remainingRequest,remainingApi}=require("./fixtures/merchant-remaining-write-fixture.cjs");
const remaining=require("./merchant-remaining-write-journey.cjs");
const services=require("./merchant-services-write-journey.cjs");
const {auditLoadedMerchantCss,installMerchantBootAudit}=require("./merchant-visual-isolation.cjs");
const actualCssAudits=[];

const port=4281;
const origin="http://127.0.0.1:"+port;
const output="artifacts/lojista-integral";
const baseline=process.env.MIGUEL_VISUAL_BASELINE==="1";
const requiredWidths=[360,390,768,1024,1358,1440,1920];
const widths=process.env.MERCHANT_TEST_WIDTH?[Number(process.env.MERCHANT_TEST_WIDTH)]:requiredWidths;
assert.ok(widths.every(width=>requiredWidths.includes(width)),"Only approved widths are valid");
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
 const store={checkout_delivery_mode:"integrated",id:storeId,slug:"loja-fixture",owner_id:owner.id,onboarding_step:7,
  sales_mode:mode,suspended_at:null,draft:{name:"Vitrine de Teste",segment:"Moda",font:"moderno",layoutId:"classico"}};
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
  stores:[store],categories:[{id:"category-1",name:"Camisas",subcategories:[{id:"subcategory-1",name:"Linho",category_id:"category-1"}]},{id:"category-2",name:"Blusas"},{id:"category-3",name:"Acessórios sem foto"}],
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

const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port",String(port),"--strictPort"],{env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"inherit"});
let browser;const report=[];
async function fixtures(page,data,calls,errors){
 await installMerchantBootAudit(page);
 const guard=handler=>async route=>{try{await handler(route);}catch(error){const detail=`Fixture ${route.request().method()} ${new URL(route.request().url()).pathname}: ${error.stack||error}`;errors.push(detail);console.error(detail);await route.fulfill({status:500,json:{message:"Fixture contract violation"}}).catch(()=>{});}};
 await page.addInitScript(user=>localStorage.setItem("sb-vitrina-test-auth-token",JSON.stringify({access_token:"test-token",token_type:"bearer",refresh_token:"test",expires_at:Math.floor(Date.now()/1000)+3600,user})),owner);
 await page.route("**/*",route=>{const url=new URL(route.request().url());return url.origin===origin||url.origin==="https://vitrina-test.supabase.co"?route.fallback():route.abort();});
 await page.route("https://vitrina-test.supabase.co/**",guard(async route=>{
  const request=route.request(),url=new URL(request.url()),key=url.pathname.split("/").at(-1),method=request.method();
  if(await productRequest(route,data,calls,storeId,owner))return;
  if(await operationRequest(route,data,calls,storeId))return;
  if(await remainingRequest(route,data,calls,storeId,owner))return;
  if(method==="POST"&&key==="commercial_category_mutation"){
   const p=request.postDataJSON();calls.push({key,p});if(p.mutation==="new")data.categories.push({id:"created-category",name:p.category_name});else if(p.mutation==="edit")data.categories=data.categories.map(x=>x.id===p.category_id?{...x,name:p.category_name}:x);else data.categories=data.categories.filter(x=>x.id!==p.category_id);return route.fulfill({json:true});
  }
  if(key==="customers"&&["POST","PATCH","DELETE"].includes(method)){
   const p=request.postDataJSON();calls.push({key,method,p});
   const id=(url.searchParams.get("id")||"").replace(/^eq\./,"");
   if(method==="POST"){data.customers.push({id:"created-customer",...p});return route.fulfill({json:{id:"created-customer"}});}
   if(method==="PATCH"){data.customers=data.customers.map(x=>x.id===id?{...x,...p}:x);return route.fulfill({json:{id}});}
   data.customers=data.customers.filter(x=>x.id!==id);return route.fulfill({json:{id}});
  }
  if(key==="stores"&&request.headers()["accept"]?.includes("vnd.pgrst.object"))return route.fulfill({json:data.store});
  if(key==="products"&&url.searchParams.get("id")?.startsWith("eq."))return route.fulfill({json:data.products.find(x=>x.id===url.searchParams.get("id").slice(3))??null});
  return route.fulfill({json:({user:owner,...data})[key]??[]});
 }));
 await page.route("**/api/**",guard(async r=>{if(await productDeleteRequest(r,data,calls,storeId,origin))return;if(await remainingApi(r,data,calls,storeId,origin))return;return r.fulfill({status:503,json:{message:"Fixture isolada"}});}));
}
async function ready(page,section){
 await page.goto(origin+"/painel?secao="+section);await page.locator('[data-workspace-loading="false"]').waitFor({timeout:30000});
}
const residualVisualClasses=new Set();
async function capture(page,width,section,stage){
 await page.evaluate(()=>document.fonts.ready);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,"overflow "+section+" "+stage);
 await page.screenshot({path:path.join(output,width+"-"+section+"-"+stage+".png"),fullPage:true,animations:"disabled"});
 if(new URL(page.url()).pathname==="/painel"){
  const audit=await auditLoadedMerchantCss(page);
  const boot=await page.evaluate(()=>window.__merchantBootAudit??[]);
  actualCssAudits.push({width,section,stage,boot,...audit});
  fs.writeFileSync(path.join(output,"actual-css-isolation.json"),JSON.stringify(actualCssAudits,null,2));
  const residual=await page.evaluate(()=>{const hits=[];const old=/^(?:vt|ka|kd|kt|km|kl|kat|ss|vs|first|commercial|merchant|appearance|orders|cl|sg|v2|vitrina)-|^katalu-admin$|^sr-only$/;function visit(root){for(const el of root.children??[]){if(el.matches("[data-layout-boundary],[data-layout-bag],[data-zoom-owner]"))continue;for(const cls of el.classList)if(old.test(cls))hits.push(cls);if(el.shadowRoot)visit(el.shadowRoot);visit(el);}}visit(document.body);return [...new Set(hits)].sort();});
  for(const name of residual)residualVisualClasses.add(name);
  fs.writeFileSync(path.join(output,"residual-visual-classes.json"),JSON.stringify([...residualVisualClasses].sort(),null,2));
 }
}
(async()=>{
 fs.mkdirSync(output,{recursive:true});
 for(let i=0;i<150;i++){if(await fetch(origin).then(r=>r.ok,()=>false))break;if(i===149)throw Error("Vite não iniciou");await new Promise(r=>setTimeout(r,200));}
 browser=await chromium.launch({headless:true});
 for(const width of widths){
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:"reduce",...(width===390?{recordVideo:{dir:path.join(output,"video"),size:{width,height:900}}}:{})});
  const page=await context.newPage(),data=makeFixtures("storefront"),calls=[],errors=[];page.on("pageerror",e=>errors.push(e.message));await fixtures(page,data,calls,errors);
  for(const section of ["produtos","categorias","clientes"]){
   const row={width,section,ok:false,errors:[]};try{
    await ready(page,section);const title=section==="produtos"?"Produtos":section==="categorias"?"Categorias":"Clientes";await page.getByRole("heading",{name:title,exact:true}).waitFor();
    const table=page.getByRole("table",{name:section==="produtos"?"Lista de produtos":section==="categorias"?"Lista de categorias":"Clientes da loja"});await table.waitFor();
    assert.ok(await table.locator("tbody tr").count()>=2);
    assert.equal(await table.evaluate(e=>getComputedStyle(e).fontFamily.split(",")[0].replaceAll('"',"")),"Inter");
    await capture(page,width,section,"listagem");
    if(section==="produtos"){
     await page.getByRole("checkbox",{name:"Selecionar Camisa Linho Areia"}).check();await page.getByRole("button",{name:"Editar em massa"}).waitFor();await page.getByRole("button",{name:"Limpar",exact:true}).click();
     const action=page.getByRole("button",{name:"Ações de Camisa Linho Areia",exact:true});await action.click();await page.getByRole("button",{name:"Arquivar",exact:true}).waitFor();await page.keyboard.press("Escape");await page.getByRole("button",{name:"Arquivar",exact:true}).waitFor({state:"hidden"});
     await page.getByRole("link",{name:"Novo produto",exact:true}).last().click();await page.getByRole("heading",{name:"Novo produto",exact:true}).waitFor();await capture(page,width,section,"cadastro");assert.equal(await page.locator("[data-product-editor] fieldset[data-section]:visible").count(),1,"Uma única etapa do editor visível");const next=page.getByRole("button",{name:"Próximo",exact:true});await next.click();await page.locator('[data-section="photos"]:visible').waitFor();assert.equal(await page.locator("[data-product-editor] fieldset[data-section]:visible").count(),1);await capture(page,width,section,"fotos");
     row.writes=await productWriteJourney(page,data,calls,storeId,ready,stage=>capture(page,width,section,stage));
    }else if(section==="categorias"){
     await page.getByRole("button",{name:"Nova categoria"}).click();let dialog=page.getByRole("dialog",{name:"Nova categoria"});await dialog.waitFor();await dialog.getByLabel("Nome").fill("Categoria QA");await capture(page,width,section,"nova");await dialog.getByRole("button",{name:"Salvar categoria"}).click();await dialog.waitFor({state:"hidden"});await page.getByText("Categoria QA",{exact:true}).waitFor();assert.ok(calls.some(x=>x.key==="commercial_category_mutation"&&x.p.category_name==="Categoria QA"&&x.p.shop===storeId));
     await page.getByRole("button",{name:"Gerenciar Categoria QA",exact:true}).click();await page.getByRole("group",{name:"Gerenciar Categoria QA",exact:true}).getByRole("button",{name:"Editar",exact:true}).click();dialog=page.getByRole("dialog",{name:"Editar categoria"});await dialog.getByLabel("Nome").fill("Categoria QA editada");await dialog.getByRole("button",{name:"Salvar categoria"}).click();await page.getByText("Categoria QA editada",{exact:true}).waitFor();await ready(page,section);await table.getByText("Categoria QA editada",{exact:true}).waitFor();
     await page.getByRole("button",{name:"Gerenciar Categoria QA editada",exact:true}).click();await page.getByRole("group",{name:"Gerenciar Categoria QA editada",exact:true}).getByRole("button",{name:"Excluir",exact:true}).click();dialog=page.getByRole("dialog",{name:"Excluir categoria"});await dialog.getByRole("button",{name:"Excluir",exact:true}).click();await dialog.waitFor({state:"hidden"});await table.getByText("Categoria QA editada",{exact:true}).waitFor({state:"hidden"});assert.ok(calls.some(x=>x.key==="commercial_category_mutation"&&x.p.mutation==="delete"&&x.p.shop===storeId));await ready(page,section);await table.waitFor();assert.equal(await table.getByText("Categoria QA editada",{exact:true}).count(),0);row.writes={create:true,edit:true,delete:true,persistedAfterReload:true};
    }else{
     await page.getByRole("button",{name:"Novo cliente"}).click();let dialog=page.getByRole("dialog",{name:"Novo cliente"});await dialog.getByLabel("Nome").fill("Contato QA");await dialog.getByLabel("Telefone").fill("62999999999");await capture(page,width,section,"novo");await dialog.getByRole("button",{name:"Salvar cliente"}).click();await page.getByText("Contato QA",{exact:true}).waitFor();assert.ok(calls.some(x=>x.key==="customers"&&x.method==="POST"&&x.p.store_id===storeId));
     await page.getByRole("button",{name:"Gerenciar Contato QA",exact:true}).click();await page.getByRole("group",{name:"Gerenciar Contato QA",exact:true}).getByRole("button",{name:"Editar",exact:true}).click();dialog=page.getByRole("dialog",{name:"Editar cliente"});await dialog.getByLabel("Nome").fill("Contato QA editado");await dialog.getByRole("button",{name:"Salvar cliente"}).click();await page.getByText("Contato QA editado",{exact:true}).waitFor();await ready(page,section);await table.getByText("Contato QA editado",{exact:true}).waitFor();
     await page.getByRole("button",{name:"Gerenciar Contato QA editado",exact:true}).click();await page.getByRole("group",{name:"Gerenciar Contato QA editado",exact:true}).getByRole("button",{name:"Excluir",exact:true}).click();dialog=page.getByRole("dialog",{name:"Excluir cliente"});await dialog.getByRole("button",{name:"Excluir contato"}).click();await dialog.waitFor({state:"hidden"});await table.getByText("Contato QA editado",{exact:true}).waitFor({state:"hidden"});assert.ok(calls.some(x=>x.key==="customers"&&x.method==="DELETE"));await ready(page,section);await table.waitFor();assert.equal(await table.getByText("Contato QA editado",{exact:true}).count(),0);row.writes={create:true,edit:true,delete:true,persistedAfterReload:true};
    }
    row.ok=true;
   }catch(e){row.error=String(e.stack||e);console.error("INTEGRATED_FAILURE",width,section,row.error);await page.screenshot({path:path.join(output,width+"-"+section+"-error.png")}).catch(()=>{});}finally{row.errors=errors.splice(0);if(row.errors.length)row.ok=false;report.push(row);fs.writeFileSync(path.join(output,"report.json"),JSON.stringify(report,null,2));}
  }
  for(const [section,title,journey] of [["estoque","Estoque",stockWriteJourney],["pedidos","Pedidos",orderWriteJourney]]){
   const row={width,section,kind:"escrita",ok:false,errors:[]};try{
    await ready(page,section);await page.getByRole("heading",{name:title,exact:true}).waitFor();
    row.writes=await journey(page,data,calls,ready,stage=>capture(page,width,section,stage));row.ok=true;
   }catch(e){row.error=String(e.stack||e);console.error("INTEGRATED_FAILURE",width,section,row.error);await page.screenshot({path:path.join(output,width+"-"+section+"-write-error.png")}).catch(()=>{});}
   finally{row.errors=errors.splice(0);if(row.errors.length)row.ok=false;report.push(row);fs.writeFileSync(path.join(output,"report.json"),JSON.stringify(report,null,2));}
  }
  await context.close();
 }
 // Test every enabled destination in both sales modes, retaining business feature gates.
 const destinations={
  common:[["visao-geral","Visão geral"],["configurar-loja",null],["configuracao","Personalizar loja"],["produtos","Produtos"],["categorias","Categorias"],["estoque","Estoque"],["importar","Importar produtos"],["compras","Compras e fornecedores"],["pedidos","Pedidos"],["catalogo-pedidos","Pedidos"],["loja-pedidos","Pedidos"],["clientes","Clientes"],["dominio","Domínio próprio"],["previa","Minha vitrine"]],
  catalog:[["catalogo-config","Pagamento e recebimento pelo WhatsApp"],["faturamento","Financeiro do catálogo"]],
  storefront:[["loja-config","Meios de pagamento da loja virtual"],["loja-frete","Frete e retirada"],["loja-integracoes","Integrações"],["marketing",null],["faturamento","Vendas confirmadas"],["contas-pagar","Financeiro do catálogo"]]
 };
 for(const mode of ["catalog","storefront"])for(const width of widths){
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:"reduce",...(width===390?{recordVideo:{dir:path.join(output,"video",mode),size:{width,height:900}}}:{})});
  const page=await context.newPage(),errors=[],data=makeFixtures(mode),calls=[];page.on("pageerror",e=>errors.push(e.message));await fixtures(page,data,calls,errors);
  for(const [section,title] of [...destinations.common,...destinations[mode],["conta","Minha conta"]]){
   const row={width,mode,section,kind:"destino",ok:false,errors:[]};
   try{
    if(section==="conta"){await page.goto(origin+"/conta");await page.getByRole("heading",{name:"Informações da conta",exact:true}).waitFor({timeout:15000});}
    else{await ready(page,section);if(title)await page.getByRole("heading",{name:title,exact:true}).first().waitFor({timeout:15000});else await page.locator('[data-ui-island="v1"]').first().waitFor({timeout:15000});}
    const island=page.locator('[data-ui-island="v1"]').first();await island.waitFor({timeout:15000});
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('[data-ui-island="v1"]')).some(x=>x.shadowRoot?.querySelector('.ui-root h1,.ui-root h2,.ui-root h3')),{timeout:15000});
    assert.equal(await island.evaluate(e=>getComputedStyle(e.shadowRoot.querySelector(".ui-root")).fontFamily.split(",")[0].replaceAll('"',"")),"Inter");
    try{row.isolation=await require("./merchant-visual-isolation.cjs").auditMerchantIsolation(page);}catch(e){row.isolationError=String(e.stack||e);console.error("ISOLATION_FAILURE",width,mode,section,row.isolationError);}
    await capture(page,width,mode+"-"+section,"destino");
    if(section==="configuracao"){await page.getByRole("tab",{name:"Dados e contatos"}).click();await page.getByRole("heading",{name:"Dados e contatos",exact:true}).waitFor();await capture(page,width,mode+"-dados","destino");}
    if(section==="pedidos"){await page.getByRole("button",{name:"Ver pedido de Carla Teste"}).click();const dialog=page.getByRole("dialog",{name:"Pedido #1008"});await dialog.waitFor();await capture(page,width,mode+"-pedidos","detalhe");await dialog.getByRole("button",{name:"Fechar pedido",exact:true}).click();await dialog.waitFor({state:"hidden"});}
    if(section==="compras"){await page.getByRole("button",{name:"Fornecedores",exact:true}).click();await page.getByRole("button",{name:"Novo fornecedor"}).click();await page.getByRole("heading",{name:"Novo fornecedor",exact:true}).waitFor();await capture(page,width,mode+"-fornecedores","formulario");}
    if(section==="contas-pagar"||section==="faturamento"&&mode==="catalog"){await page.getByRole("button",{name:"Nova despesa"}).click();const dialog=page.getByRole("dialog",{name:"Nova despesa"});await dialog.waitFor();await capture(page,width,mode+"-"+section,"despesa");await dialog.getByRole("button",{name:"Fechar",exact:true}).click();await dialog.waitFor({state:"hidden"});}
    // Existing destination assertions remain; extend them with real UI mutations.
    const snap=stage=>capture(page,width,mode+"-"+section,stage);
    if(section==="importar")row.writes=await remaining.imported(page,data,calls,ready,snap);
    if(section==="compras"){await ready(page,section);row.writes=await remaining.purchases(page,data,calls,ready,snap);}
    if(section==="contas-pagar"||section==="faturamento"&&mode==="catalog")row.writes=await remaining.finance(page,data,calls,ready,snap,section);
    if(section==="configuracao"){await ready(page,section);row.writes=await services.settings(page,data,calls,ready,snap);}
    if(section==="catalogo-config"||section==="loja-config")row.writes=await services.sales(page,data,calls,ready,snap,section);
    if(section==="loja-frete")row.writes=await services.shipping(page,data,calls,ready,snap);
    if(section==="loja-integracoes")row.writes=await services.integrations(page,data,calls,ready,snap);
    if(section==="dominio")row.writes=await services.domain(page,data,calls,ready,snap);
    if(section==="conta")row.writes=await services.account(page,data,calls,ready,snap,origin,owner);
    row.ok=!row.isolationError;
   }catch(e){row.error=String(e.stack||e);console.error("INTEGRATED_FAILURE",width,mode,section,row.error);await page.screenshot({path:path.join(output,width+"-"+mode+"-"+section+"-error.png")}).catch(()=>{});}
   finally{row.errors=errors.splice(0);if(row.errors.length)row.ok=false;report.push(row);fs.writeFileSync(path.join(output,"report.json"),JSON.stringify(report,null,2));}
  }
  await context.close();
 }
 console.log("MERCHANT_RESIDUAL_CLASSES",JSON.stringify([...residualVisualClasses].sort()));
 assert.equal(residualVisualClasses.size,0,"Classes visuais antigas ainda renderizadas no painel: "+[...residualVisualClasses].join(", "));
 const cssFailures=actualCssAudits.filter(x=>!x.nodes||x.globalLegacySheet||x.changed.length||!x.boot.length||x.boot.some(row=>row.rawLoading||row.display==="none"||!row.font.includes("Inter")||row.width!==x.width||row.critical.length<5||row.critical.some(loaded=>!loaded)));
 console.log("ACTUAL_CSS_AUDIT",JSON.stringify({captures:actualCssAudits.length,failures:cssFailures.map(x=>({width:x.width,section:x.section,stage:x.stage,changes:x.changed.length,first:x.changed.slice(0,3)}))}));
 assert.ok(actualCssAudits.length>0&&!cssFailures.length,"CSS real interferiu no painel: consulte actual-css-isolation.json");
 console.log("INTEGRATED_REPORT",JSON.stringify(report));const expected=widths.length*(5+destinations.common.length*2+destinations.catalog.length+destinations.storefront.length+2);assert.ok(report.length===expected&&report.every(r=>r.ok),"Todas as jornadas dirigidas são obrigatórias");
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{await browser?.close();server.kill();});
