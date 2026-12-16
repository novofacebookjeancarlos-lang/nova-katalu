const auditFailures=[];
const {chromium}=require("playwright");
const axe=require("axe-core");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {spawn}=require("node:child_process");

const port=Number(process.env.MIGUEL_VISUAL_PORT||4266);
const origin="http://127.0.0.1:"+port;
const output=process.env.F04_OUTPUT||"artifacts/f04/implementation";
const baseline=process.env.MIGUEL_VISUAL_BASELINE==="1";
const widths=[375,390,768,1280,1440,1920];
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

/* The fixture above comes from the pre-existing merchant visual test.
 * Here all routing and UI are the actual application, with no production credentials.
 */
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port",String(port),"--strictPort"],{
 env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"inherit"
});
const evidence=[];
fs.mkdirSync(output,{recursive:true});
const write=()=>fs.writeFileSync(path.join(output,"evidence.json"),JSON.stringify({scope:"actual React app; mocked owner/auth/data only",widths,evidence},null,2));
async function waitServer(){for(let n=0;n<120&&server.exitCode===null;n++){if(await fetch(origin).then(r=>r.ok,()=>false))return;await new Promise(ok=>setTimeout(ok,250));}throw Error("Vite not ready");}
async function routePage(page,fixture){
 await page.addInitScript(user=>localStorage.setItem("sb-vitrina-test-auth-token",JSON.stringify({access_token:"test-token",token_type:"bearer",refresh_token:"test",expires_at:Math.floor(Date.now()/1000)+3600,user})),owner);
 await page.route("**/*",route=>{
  const url=new URL(route.request().url());
  if(url.origin===origin){
   if(url.pathname.startsWith("/api/"))return route.fulfill({status:503,json:{message:"Serviço não usado na homologação visual."}});
   return route.continue();
  }
  if(url.origin==="https://vitrina-test.supabase.co"){
   const key=url.pathname.split("/").at(-1);
   if(key==="merchant_product_page"){
    const {merchantProductPageFixture}=require("./merchant-product-page-fixture.cjs");
    const data={...fixture,variants:fixture.products.flatMap(p=>p.variants.map(v=>({...v,store_id:p.store_id,product_id:p.id})))};
    return merchantProductPageFixture(route,data,true,owner.id);
   }
   return route.fulfill({json:fixture[key]??[]});
  }
  return route.abort();
 });
}
async function capture(page,width,screen,mode){
 await page.evaluate(()=>document.fonts.ready);
 await page.waitForFunction(()=>Array.from(document.fonts).some(face=>face.family==='Inter'&&face.status==='loaded')&&document.fonts.check('500 14px Inter'));
 const measure=await page.evaluate(()=>{
  const shell=document.querySelector('[data-admin-appearance="tailadmin"]'),header=document.querySelector('[data-shell-header="merchant"]'),rail=document.querySelector('[data-shell-rail="merchant"]');
  if(!shell||!header||!rail)throw Error("AdminShell missing");
  const c=getComputedStyle(shell),h=header.getBoundingClientRect(),r=rail.getBoundingClientRect();
  return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,font:c.fontFamily,loaded:Array.from(document.fonts).some(face=>face.family==="Inter"&&face.status==="loaded")&&document.fonts.check("500 14px Inter"),canvas:c.backgroundColor,primary:c.getPropertyValue("--vt-blue").trim(),brand:c.getPropertyValue("--ui-color-brand").trim(),headerWidth:h.width,headerHeight:h.height,railWidth:r.width,railVisible:getComputedStyle(rail).display!=="none",headers:document.querySelectorAll('[data-shell-header="merchant"]').length,legacyHeader:document.querySelectorAll(".merchant-topbar").length};
 });
 assert.equal(measure.scrollWidth,width,screen+" document overflow");
 assert.match(measure.font,/^"?Inter"?[, ]/);assert.equal(measure.loaded,true);assert.equal(measure.primary,"#465fff","legacy screen palette preserved");assert.equal(measure.brand,"#6441db","shared Flux brand token");assert.equal(measure.headers,1);assert.equal(measure.legacyHeader,0);
 if(width>=1024){assert.equal(measure.railVisible,true);assert(Math.abs(measure.railWidth-240)<1,"Flux rail geometry");assert.equal(measure.headerHeight,64,"Flux header geometry")}else {assert.equal(measure.railVisible,false);assert.equal(measure.headerHeight,64,"compact mobile header geometry");}
 await page.screenshot({path:path.join(output,mode+"-"+screen+"-"+width+".png"),fullPage:true,animations:"disabled"});
 evidence.push({screen,mode,...measure});write();
}
(async()=>{
 await waitServer();const browser=await chromium.launch({args:["--disable-gpu"]});
 try{
  for(const width of widths){
   const mode="storefront",fixture=makeFixtures(mode);
   const now=new Date(),day=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
   fixture.merchant_overview_summary.daily=[{day,value:8490,count:1}];
   const page=await browser.newPage({viewport:{width,height:1000},reducedMotion:"reduce"});
   const errors=[];page.on("pageerror",e=>errors.push(e.message));
   try{
    await routePage(page,fixture);
    await page.goto(origin+"/painel",{waitUntil:"domcontentloaded"});
    await page.getByRole("heading",{name:"Visão geral",exact:true}).waitFor();
    await page.getByRole("link",{name:/^Categorias 3/}).waitFor();
    assert.equal(await page.locator("a.pt-dashboard-metric").count(),4,"four real overview metrics");
    for(const name of [/^Faturamento confirmado R\$/, /^Pedidos recebidos 2/, /^Produtos 2/, /^Categorias 3/])assert.equal(await page.getByRole("link",{name}).count(),1,"unique metric "+name);
    await capture(page,width,"dashboard",mode);
    if(width>=1024){
     const search=page.getByRole("textbox",{name:"Buscar no painel"});await search.fill("Produtos");await search.press("Enter");
     await page.getByRole("table",{name:"Lista de produtos"}).getByRole("row").filter({hasText:"Camisa Linho Areia"}).waitFor();
    }else{
     await page.getByRole("button",{name:"Menu",exact:true}).click();
     const menu=page.getByRole("dialog",{name:"Navegação da loja"});await menu.waitFor();
     await page.evaluate(axe.source);const issues=await page.evaluate(async()=> (await axe.run(document.querySelector(".ka-merchant-menu"),{runOnly:{type:"rule",values:["color-contrast"]}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})));console.log("F04_AXE",JSON.stringify({width,stage:"mobile-navigation",issues}));if(issues.length)auditFailures.push({width,stage:"mobile-navigation",issues});
     await menu.getByRole("button",{name:"Produtos",exact:true}).click();
     await page.screenshot({path:path.join(output,mode+"-menu-"+width+".png"),animations:"disabled"});
     await menu.getByRole("link",{name:"Produtos",exact:true}).click();
     await page.getByRole("table",{name:"Lista de produtos"}).getByRole("row").filter({hasText:"Camisa Linho Areia"}).waitFor();
    }
    await capture(page,width,"products",mode);
    const table=page.getByRole("table",{name:"Lista de produtos"}),rows=table.locator("tbody tr");
    const filter=page.getByRole("searchbox",{name:"Buscar produto"});await filter.fill("LINHO");
    await table.getByRole("row").filter({hasText:"Camisa Linho Areia"}).waitFor();
    await page.waitForFunction(t=>t.querySelectorAll("tbody tr").length===1&&t.querySelector("tbody")?.textContent?.includes("Camisa Linho Areia"),await table.elementHandle());
    await filter.fill("");
    await rows.nth(1).waitFor();
    await page.getByRole("link",{name:"Novo produto",exact:true}).last().click();
    await page.getByRole("heading",{name:"Novo produto",exact:true}).waitFor();
    await capture(page,width,"add-product",mode);
    const field=page.locator('input[name="name"]');await field.fill("Produto F04 — somente fixture");
    await page.getByRole("navigation",{name:"Seções do editor"}).getByRole("button",{name:"Preços",exact:true}).click();
    await page.locator('input[name="price"]').fill("99.90");
    await capture(page,width,"add-product-price",mode);
    await page.getByRole("navigation",{name:"Seções do editor"}).getByRole("button",{name:"Informações",exact:true}).click();
    assert.equal(await field.inputValue(),"Produto F04 — somente fixture");
    // No writes, billing or uploads: only actual draft controls in an isolated browser.
    await page.goto(origin+"/painel?secao=pedidos",{waitUntil:"domcontentloaded"});
    await page.getByRole("button",{name:/Ver pedido de Carla Teste/}).waitFor();
    await capture(page,width,"orders",mode);
    await page.getByRole("button",{name:/Ver pedido de Carla Teste/}).click();
    const order=page.getByRole("dialog",{name:"Pedido #1008"});await order.getByRole("heading",{name:/Itens do pedido/}).waitFor();assert.ok(await order.getByText("Camisa Linho Areia",{exact:true}).isVisible());
    await page.screenshot({path:path.join(output,mode+"-order-detail-"+width+".png"),animations:"disabled"});
    assert.deepEqual(errors,[],"page errors at "+width);
    console.log("F04_APP_CAPTURE",width,"PASS");
   }catch(e){await page.screenshot({path:path.join(output,"failure-"+width+".png"),fullPage:true}).catch(()=>{});auditFailures.push({width,error:String(e.stack||e)});console.error(e)}
   finally{await page.close()}
  }
  assert.deepEqual(auditFailures,[],"Todas as resoluções TailAdmin são obrigatórias");
 }finally{await browser.close();write()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.kill());
