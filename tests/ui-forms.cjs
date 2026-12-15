const { merchantProductPageFixture } = require("./merchant-product-page-fixture.cjs");
const { merchantOverviewFixture } = require("./merchant-overview-fixture.cjs");
const { chromium } = require("playwright");
const axe = require("axe-core");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { checkMarketplaceStandby } = require("./marketplace-ui-fixture.cjs");

const base = "http://127.0.0.1:4187";
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "dev", "--host", "127.0.0.1", "--port", "4187", "--strictPort"], {
  env: { ...process.env, VITE_SUPABASE_URL: "https://vitrina-test.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "test-key" },
  stdio: "ignore",
});
const visualFailures=[];
function recordViolations(width,stage,violations){
 console.log("ONBOARDING_AXE",JSON.stringify({width,stage,violations}));
 if(violations.length)visualFailures.push({width,stage,violations});
}
const expandedAccessibility=process.env.F04B_EXPECT_TAILADMIN==="1";
async function openMerchantNavigation(page){
 const toggle=page.getByRole("button",{name:"Menu",exact:true});
 if(await toggle.isVisible()){
  await toggle.click();
  await page.getByRole("dialog",{name:"Navegação da loja"}).waitFor();
 }
 await page.getByRole("navigation",{name:"Operação da loja"}).waitFor();
}
async function auditOnboarding(page,width,stage){
 await page.evaluate(async()=>{
  await document.fonts.ready;
  await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));
 });
 await page.addScriptTag({content:axe.source});
 const violations=await page.evaluate(async()=> (await axe.run()).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})));
 recordViolations(width,stage,violations);
}

async function verifyFieldAccessibility(browser,width){
 const fixture=await browser.newPage({viewport:{width,height:900}});
 try{
  await fixture.route(base+"/__field_accessibility",route=>route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Field</title></head><body><div id="root"></div><script type="module">import RefreshRuntime from "/@react-refresh";RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;import("/tests/fixtures/field-accessibility-harness.tsx").then(m=>m.mount());</script></body></html>'}));
  await fixture.goto(base+"/__field_accessibility");
  const cases=[
   ["Nome",null,false],["Código","Informe o código.",false],
   ["Quantidade","Quantidade inválida.",true],["Domínio","Descrição existente. Informe o domínio. Domínio inválido.",true],
   ["Tipo",null,false],["Mensagem","Informe a mensagem.",false],
  ];
  const control=name=>fixture.getByLabel(name,{exact:true});
  for(const [name,description,invalid] of cases){
   const field=control(name);await field.waitFor();
   assert.equal(await field.evaluate(el=>el.labels[0].control===el),true,name);
   assert.equal(await field.evaluate(el=>el.getAttribute("aria-invalid")==="true"),invalid,name);
   assert.equal(await field.evaluate(el=>(el.getAttribute("aria-describedby")??"").split(/\s+/).filter(Boolean).map(id=>{const target=document.getElementById(id);if(!target)throw Error("Missing description: "+id);return target.textContent;}).join(" ")),description??"",name);
   const snapshot=await field.ariaSnapshot();assert.ok(snapshot.includes('"'+name+'"'),snapshot);
  }
  assert.equal(await control("Domínio").getAttribute("id"),"existing-domain");
  assert.equal(await control("Tipo").getAttribute("aria-invalid"),"false");
  const ids=await fixture.locator("[id]").evaluateAll(nodes=>nodes.map(el=>el.id));
  assert.equal(new Set(ids).size,ids.length,"IDs duplicados");
  await fixture.locator("label").filter({has:control("Nome")}).locator("span").first().click();
  assert.equal(await control("Nome").evaluate(el=>el===document.activeElement),true);
  await fixture.keyboard.press("Tab");
  assert.equal(await control("Código").evaluate(el=>el===document.activeElement&&el.matches(":focus-visible")&&getComputedStyle(el).outlineStyle!=="none"),true);
  const domain=control("Domínio"),id=await domain.getAttribute("id"),before=await domain.getAttribute("aria-describedby");
  if(process.env.UI_SCREENSHOTS)await fixture.screenshot({path:process.env.UI_SCREENSHOTS+"/field-regression-"+width+".png",fullPage:true});
  await domain.fill("exemplo.com.br");
  assert.equal(await domain.inputValue(),"exemplo.com.br");
  assert.equal(await domain.getAttribute("id"),id);
  assert.equal(await domain.getAttribute("aria-invalid"),"false");
  assert.notEqual(await domain.getAttribute("aria-describedby"),before);
  assert.equal(await domain.evaluate(el=>el===document.activeElement),true);
  assert.equal(await fixture.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await auditOnboarding(fixture,width,"field-regression");
  console.log("FIELD_ACCESSIBILITY_PASS",width);
 }finally{await fixture.close();}
}

async function ready() {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (server.exitCode !== null) break;
    if (await fetch(base).then(response => response.ok, () => false)) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error("O servidor local de teste não iniciou.");
}

(async () => {
  await ready();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
  try {
    for (const width of (process.env.EVA_VIEWPORTS ? process.env.EVA_VIEWPORTS.split(',').map(Number).filter(w=>[375,390,768,1280,1440,1920].includes(w)) : [1920, 1440, 1024, 768, 390])) {
      try {
      const guest = await browser.newPage({ viewport: { width, height: width === 1920 ? 1320 : 900 } });
      await guest.route("https://vitrina-test.supabase.co/**", route => route.fulfill({json: {}}));
      for (const [mode, heading, output] of [
        ["entrar", "Acesse seu painel", "login"],
        ["cadastro", "Acesse seu painel", "cadastro-restrito"],
        ["recuperar", "Recupere sua senha", "recuperar"],
      ]) {
        await guest.goto(base + "/acesso?modo=" + mode);
        await guest.getByRole("heading", { name: heading }).waitFor();
        const accessTokens = await guest.locator(".ka-auth").evaluate(element => {
          const style = getComputedStyle(element);
          const probe = document.createElement("span");
          probe.hidden = true;
          probe.style.backgroundColor = "var(--vt-canvas)";
          element.append(probe);
          const canvas = style.backgroundColor;
          const expected = getComputedStyle(probe).backgroundColor;
          probe.remove();
          return { canvas, expected, font: style.fontFamily };
        });
        // The central Vitrina palette supersedes the retired Remote literal.
        assert.match(accessTokens.expected, /^rgb\(\d+, \d+, \d+\)$/, "token de fundo ausente ou transparente");
        assert.equal(accessTokens.canvas, accessTokens.expected, "fundo de acesso deve usar o token central --vt-canvas");
        assert.match(accessTokens.font, /DM Sans/, "acesso deve usar a tipografia unificada");
        if(process.env.F04B_EXPECT_TAILADMIN==="1")assert.match(accessTokens.font,/Outfit/,"autenticação usa a fonte TailAdmin");
        if (width >= 768) {
          assert.equal(await guest.locator(".access-nav .access-mobile-brand").isVisible(), false,
            "marca exclusiva do celular não deve aparecer ao lado do link desktop");
          // The approved current access layout centers the card in its grid row.
          // Verify usable placement, not the retired Remote absolute y-coordinate.
          await guest.evaluate(async()=>{await document.fonts.ready;await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
          const geometry=await guest.locator(".ka-auth").evaluate(el=>{
            const bounds=selector=>{const r=el.querySelector(selector).getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right};};
            return {nav:bounds(".access-nav"),card:bounds(".access-content"),heading:bounds(".access-heading"),footer:bounds(".access-footer"),submit:bounds(".access-submit"),height:window.innerHeight,width:window.innerWidth};
          });
          assert.ok(geometry.card.top>=geometry.nav.bottom && geometry.card.bottom<=geometry.footer.top,"formulário não deve sobrepor navegação ou rodapé: "+JSON.stringify(geometry));
          assert.ok(geometry.heading.top>=geometry.card.top && geometry.submit.bottom<=geometry.card.bottom && geometry.submit.bottom<=geometry.height,"título e botão precisam caber na área visível: "+JSON.stringify(geometry));
          assert.ok(geometry.card.left>=0 && geometry.card.right<=geometry.width,"formulário deve caber horizontalmente");
        }
        assert.equal(await guest.evaluate(() => document.documentElement.scrollWidth), width, output + " com rolagem lateral");
        await guest.addScriptTag({ content: axe.source });
        // Assess the final rendered palette, without weakening axe checks or disabling motion.
        await guest.evaluate(async () => {
          await document.fonts.ready;
          await Promise.all(document.getAnimations().filter(animation =>
            animation.effect?.getTiming().iterations !== Infinity
          ).map(animation => animation.finished.catch(() => {})));
        });
        const accessViolations = await guest.evaluate(async () => (await axe.run()).violations.map(item=>({
          id:item.id, nodes:item.nodes.map(node=>({target:node.target,summary:node.failureSummary}))
        })));
        recordViolations(width,"acesso-"+output,accessViolations);
        if (process.env.UI_SCREENSHOTS) await guest.screenshot({path: `${process.env.UI_SCREENSHOTS}/${output}-${width}.png`,fullPage:true});
      }
      if(process.env.F04B_EXPECT_TAILADMIN==="1"){
        for(const route of ["/confirmar-email","/recuperar-senha","/revenda","/revenda-entrada"]){
         await guest.goto(base+route);
         await guest.locator('[data-admin-appearance="tailadmin"]').first().waitFor();
         await guest.getByRole("heading",{level:1}).first().waitFor();
         await auditOnboarding(guest,width,route);
         assert.equal(await guest.evaluate(()=>document.documentElement.scrollWidth),width,route+" overflow");
         if(process.env.UI_SCREENSHOTS)await guest.screenshot({path:process.env.UI_SCREENSHOTS+"/acesso-"+route.slice(1)+"-"+width+".png",fullPage:true});
        }
      }
      await guest.goto(base+"/painel");
      await guest.getByRole("heading",{name:"Acesse seu painel",exact:true}).waitFor();
      assert.equal(await guest.getByRole("button",{name:"Publicar minha vitrine",exact:true}).count(),0);
      await guest.close();
      const page = await browser.newPage({ viewport: { width, height: width === 1920 ? 1320 : 900 } });
      const user = { id: "demo-user", aud: "authenticated", email: "demo@example.test", email_confirmed_at:"2026-12-01T12:00:00Z" };
      await page.addInitScript(user => localStorage.setItem("sb-vitrina-test-auth-token", JSON.stringify({
        access_token: "test-token", token_type: "bearer", refresh_token: "test", expires_at: Math.floor(Date.now()/1000)+3600, user
      })), user);
      const fixtures = {
        stores: [{ id: "demo-shop", owner_id: user.id, slug: "demo-shop", draft: {name: "Ateliê Exemplo", segment: "Moda e acessórios", banner: "/store-demos/moda-banner.webp"}, onboarding_step: 7 }],
        subscriptions: [{store_id:"demo-shop",status:"active",paid_until:"2099-01-01"}],
        products: [{id:"p",store_id:"demo-shop",name:"Vaso",photos:["/store-demos/moda-4-1.webp"],price_cents:5000,visible:true,variants:[]}],
        variants: [], orders: [], categories: [], customers: [], merchant_purchases:[], merchant_suppliers:[], merchant_campaigns:[], merchant_coupons:[],
        catalog_finance_summary: {revenue_cents:6000,sale_count:1,paid_expenses_cents:1000,open_cents:2500,overdue_cents:0},
        catalog_expenses: [{id:"expense-fixture",description:"Embalagens",amount_cents:2500,due_date:"2099-01-01",paid_date:null}],
        sales_margin: [{ channel: "whatsapp", order_count: 1, total_cents: 6000, gross_margin_cents: 3000, missing_cost_count: 0 }],
      };
      let licenseActive=true,accountAllowed=true,selection={required:false,mode:"catalog",status:"active"};
      const identityCalls=[],planCalls=[],publicationCalls=[],retiredCalls=[],accountGuardCalls=[],checkoutModeCalls=[];
      await page.route("https://vitrina-test.supabase.co/**", route => {
        const key = new URL(route.request().url()).pathname.split("/").at(-1);
        if(key==="control_account_allowed"){accountGuardCalls.push(accountAllowed);return route.fulfill({json:accountAllowed});}
        if(key==="merchant_billing_locked")return route.fulfill({json:false});
        if(key==="merchant_product_page")return merchantProductPageFixture(route,fixtures,accountAllowed,user.id);
        if(key==="merchant_overview_summary")return route.fulfill({json:merchantOverviewFixture(fixtures)});
        if(key==="merchant_plan_limits")return route.fulfill({json:{maxProducts:1000,maxPhotos:6,productCount:fixtures.products.length}});
        if (key === "stores" && route.request().method() === "POST") throw Error("Direct store creation bypassed identity authority");
        if (key === "merchant_paid_access") {
          const {shop}=route.request().postDataJSON();
          return route.fulfill({json:accountAllowed&&licenseActive&&fixtures.stores.some(s=>s.id===shop&&!s.suspended_at)});
        }
        if (key === "commerce_connection_status") {
          assert.equal(route.request().postDataJSON().shop,fixtures.stores[0].id);
          return route.fulfill({ json: fixtures.commerce_connection_status??[] });
        }
        if (key === "choose_store_sales_mode") {
          fixtures.stores[0].sales_mode = route.request().postDataJSON().mode;
          return route.fulfill({ json: null });
        }
        if (key === "save_store_theme_patch") {
          const {p_store,p_expected,p_patch,p_onboarding}=route.request().postDataJSON();
          const store=fixtures.stores.find(item=>item.id===p_store);
          assert.ok(store,"theme RPC must target existing fixture tenant");
          assert.ok(p_onboarding>=1&&p_onboarding<=7);
          const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
          const draft=structuredClone(store.draft);
          for(const [key,value] of Object.entries(p_patch)){
            if(key==="settings"){
              draft.settings??={};
              for(const [setting,next] of Object.entries(value)){
                assert.ok(!["originPostalCode","allowPickup"].includes(setting),"shipping uses its own RPC");
                if(!same(draft.settings[setting],p_expected.settings?.[setting]))return route.fulfill({status:400,json:{code:"P0001",message:"STORE_CONCURRENT_EDIT"}});
                draft.settings[setting]=next;
              }
            }else{
              if(!same(draft[key],p_expected[key]))return route.fulfill({status:400,json:{code:"P0001",message:"STORE_CONCURRENT_EDIT"}});
              draft[key]=value;
            }
          }
          Object.assign(store,{draft,onboarding_step:p_onboarding,draft_revision:(store.draft_revision??0)+1});
          return route.fulfill({json:{draft,revision:store.draft_revision}});
        }
        if (key === "save_checkout_delivery_mode") {
          const payload=route.request().postDataJSON();
          const {shop,mode,expected_mode}=payload;
          assert.deepEqual(Object.keys(payload).sort(),["expected_mode","mode","shop"]);
          const store=fixtures.stores.find(item=>item.id===shop&&item.owner_id===user.id);
          assert.ok(store&&store.sales_mode==="storefront","checkout mode RPC must target its fixture storefront");
          assert.ok(["payment_only","payment_and_shipping","whatsapp"].includes(mode));
          if(!accountAllowed||!licenseActive||store.suspended_at)return route.fulfill({status:403,json:{code:"42501",message:"Loja indisponível"}});
          if(mode==="whatsapp"&&(!store.published||!/^\d{10,15}$/.test(String(store.published.whatsapp??"").replace(/\D/g,""))))return route.fulfill({status:400,json:{code:"P0001",message:"WHATSAPP_CONTACT_REQUIRED"}});
          if((store.checkout_delivery_mode??null)!==expected_mode)return route.fulfill({status:400,json:{code:"P0001",message:"STORE_CONCURRENT_EDIT"}});
          checkoutModeCalls.push(payload);
          store.checkout_delivery_mode=mode;
          return route.fulfill({json:mode});
        }
        if (key === "save_store_shipping_settings_cas") {
          const {shop,origin_postal_code,allow_pickup,p_expected_origin,p_expected_pickup}=route.request().postDataJSON();
          const store=fixtures.stores.find(item=>item.id===shop);
          assert.ok(store&&store.sales_mode==="storefront","shipping RPC must target its fixture storefront");
          const current=store.draft.settings??{};
          if((current.originPostalCode??"")!==(p_expected_origin??"")||(current.allowPickup??false)!==(p_expected_pickup??false))
            return route.fulfill({status:400,json:{code:"P0001",message:"STORE_CONCURRENT_EDIT"}});
          assert.ok(typeof origin_postal_code==="string"&&typeof allow_pickup==="boolean");
          assert.ok(/^\d{8}$/.test(origin_postal_code)||(origin_postal_code===""&&allow_pickup));
          const settings={originPostalCode:origin_postal_code,allowPickup:allow_pickup};
          store.draft.settings={...current,...settings};
          store.draft_revision=(store.draft_revision??0)+1;
          const active=!!store.published&&store.onboarding_step>=7;
          if(active)store.published.settings={...store.published.settings,...settings};
          return route.fulfill({json:{...settings,active}});
        }
        if (key === "publish_store_if_revision") {
          const {p_store,p_expected_revision}=route.request().postDataJSON();
          const store=fixtures.stores.find(item=>item.id===p_store);
          assert.ok(store,"publish RPC must target existing fixture tenant");
          if(store.draft_revision!==p_expected_revision)return route.fulfill({status:400,json:{code:"P0001",message:"STORE_CONCURRENT_EDIT"}});
          publicationCalls.push(p_store);
          if(!accountAllowed||!licenseActive||store.suspended_at)return route.fulfill({status:403,json:{code:"42501",message:"permission denied"}});
          Object.assign(store,{published:structuredClone(store.draft),onboarding_step:7});
          return route.fulfill({json:true});
        }
        if (key === "stores" && route.request().method() === "GET") {
          const params = new URL(route.request().url()).searchParams;
          if(params.get("select")==="checkout_delivery_mode"){
            const store=fixtures.stores.find(item=>params.get("id")===`eq.${item.id}`&&item.owner_id===user.id);
            if(!accountAllowed||!store)return route.fulfill({status:406,json:{code:"PGRST116",message:"No matching store"}});
            return route.fulfill({json:{checkout_delivery_mode:store.checkout_delivery_mode??null}});
          }
          if (params.get("select") === "published") {
            const store = fixtures.stores.find(item => params.get("id") === `eq.${item.id}` && item.owner_id === user.id);
            if (!accountAllowed || !store) {
              return route.fulfill({ status: 406, json: { code: "PGRST116", message: "No matching store" } });
            }
            return route.fulfill({ json: { published: store.published ?? null } });
          }
        }
        if (key === "stores" && route.request().method() === "PATCH") {
          Object.assign(fixtures.stores[0], route.request().postDataJSON());
          return route.fulfill({ status: 204 });
        }
        return route.fulfill({json: fixtures[key] ?? false});
      });
      await page.route("**/api/commercial**",route=>{
        const req=route.request(),view=new URL(req.url()).searchParams.get("view");
        if(req.method()==="GET"&&view==="lifetimeStatus"){
          assert.equal(req.headers().authorization,"Bearer test-token");
          return route.fulfill({json:{selection}});
        }
        if(req.method()==="POST"){
          assert.equal(req.headers().authorization,"Bearer test-token");
          const body=req.postDataJSON();
          if(body.action==="ensureStore"){
            assert.equal(accountAllowed,true);assert.equal(fixtures.stores.length,0);
            assert.deepEqual(body,{action:"ensureStore",name:"Ateliê Aurora",slug:"atelie-aurora"});
            identityCalls.push(body);
            fixtures.stores=[{id:"new-shop",owner_id:user.id,slug:body.slug,draft:{name:body.name,layoutId:"classico"},sales_mode:"catalog",onboarding_step:1,suspended_at:null}];
            return route.fulfill({json:{storeId:"new-shop",slug:body.slug}});
          }
          if(body.action==="lifetimeRequest"){
            assert.equal(accountAllowed,true);assert.equal(selection.required,true);
            assert.equal(fixtures.stores.length,1);assert.equal(body.mode,"catalog");
            planCalls.push(body.mode);selection={required:false,mode:body.mode,status:"pending"};
            fixtures.stores[0].sales_mode=body.mode;
            assert.equal(licenseActive,false,"request is not approval");
            return route.fulfill({json:{selection}});
          }
          retiredCalls.push(body.action);
        }
        return route.fulfill({status:404,json:{message:"Recurso indisponível."}});
      });
      await page.route("**/api/billing/start",()=>{throw Error("Retired merchant payment endpoint used");});
      let domainAllowed=false,domainFixture=null;const domainCalls=[];
      await page.route("**/api/billing/account**", route => {
        const params = new URL(route.request().url()).searchParams;
        if(params.get("domain")==="1"){
          if(route.request().method()==="POST"){
            const body=route.request().postDataJSON();domainCalls.push(body);
            if(body.action==="reserve"){assert.equal(domainAllowed,true);assert.equal(body.hostname,"www.exemplo-loja.com.br");domainFixture={hostname:body.hostname,hostnameStatus:"pending",sslStatus:"pending",dnsReady:false,detached:false,checking:false,details:{}};}
            if(body.action==="verify"){assert.ok(domainFixture);domainFixture={...domainFixture,hostnameStatus:"active",sslStatus:"active",dnsReady:true};}
            if(body.action==="detach"){assert.equal(body.confirm,true);domainFixture={...domainFixture,detached:true};}
          }
          return route.fulfill({json:{available:true,allowed:domainAllowed,target:"clientes.kataluu.com.br",storeUrl:"https://demo-shop.kataluu.com.br/",published:true,domain:domainFixture}});
        }
        if(params.get("canonical")==="1")return route.fulfill({status:404,json:{message:"Recurso indisponível."}});
        const shop = fixtures.stores[0];
        const subscription = fixtures.subscriptions[0];
        return route.fulfill({ json: {
          store: shop ? {id: shop.id,slug: shop.slug,mode: shop.sales_mode ?? "catalog",onboardingStep:shop.onboarding_step} : null,
          subscription: subscription ? {
            status: subscription.status,paidUntil: subscription.paid_until ?? null,
            monthlyCents: subscription.monthly_cents ?? 2990,
            hasProvider: !!subscription.hasProvider,
          } : null,
          pendingCharge: null,charges:[],sandbox:true,
          plans:[
            {id:"catalog",title:"Catálogo",detail:"Venda por WhatsApp",monthlyCents:500,available:true,
              features:["Vitrine personalizada","Produtos e categorias","Pedidos por WhatsApp"]},
            {id:"storefront",title:"Loja Virtual",detail:"Checkout e entregas",monthlyCents:null,available:false,
              features:["Tudo do catálogo","Pagamento pelo Mercado Pago","Entrega pelo Melhor Envio"]},
          ],
        }});
      });
      await page.goto(base + "/");
      await page.getByRole("heading", { name: /Ofereça catálogos e lojas virtuais/ }).waitFor();
      assert.equal(await page.title(), "Katálu");
      assert.equal(await page.locator('link[rel="icon"][sizes="32x32"]').getAttribute("href"), "/brand/favicon-32.png");
      const publicLogo = page.locator("header .katalu-brand img");
      assert.equal(await publicLogo.getAttribute("src"), "/brand/katalu-horizontal.webp");
      assert.equal(await publicLogo.evaluate(async image => { await image.decode();return image.naturalWidth; }), 640);

      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, "Landing com rolagem lateral");
      if (process.env.UI_SCREENSHOTS) await page.screenshot({ path: `${process.env.UI_SCREENSHOTS}/landing-${width}.png`, fullPage: true });
      if ([390, 1440].includes(width)) {
        for (const [label, alternative] of [["Moda", "Loja de moda de demonstração da Katálu"], ["Catálogo clássico", "Catálogo clássico de demonstração da Katálu"]]) {
          const gallery=page.getByRole("button",{name:label,exact:true});
          const preview=page.getByRole("img",{name:alternative,exact:true});
          if (await gallery.getAttribute("aria-pressed") !== "true") {
            await gallery.click();
            try { await preview.waitFor({timeout:2000}); }
            catch { await gallery.click(); }
          }
          await preview.waitFor();
          assert.equal(await gallery.getAttribute("aria-pressed"),"true");
        }
        assert.equal(await page.locator('a[href*="modo=cadastro"]').count(),0);
        assert.equal(await page.getByText("Planos mensais",{exact:true}).count(),0);
        const support=page.getByRole("link",{name:"Suporte da Katáluu pelo WhatsApp"});
        assert.equal(await support.getAttribute("href"),"https://wa.me/5562992513595");
        await page.addScriptTag({ content: axe.source });
        recordViolations(width,"landing",await page.evaluate(async () => (await axe.run()).violations.map(item => ({
          id: item.id, nodes: item.nodes.map(node=>({target:node.target,summary:node.failureSummary}))
        }))));
      }

      await page.goto(base + "/painel");
      await page.getByRole("heading",{name:"Visão geral"}).waitFor();
      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/painel-${width}.png`, fullPage: true});
      await page.addScriptTag({content:axe.source});
      const violations = await page.evaluate(async () => (await axe.run()).violations.map(item => ({
        id: item.id, targets: item.nodes.map(node => ({ target: node.target, summary: node.failureSummary }))
      })));
      recordViolations(width,"painel-inicial",violations);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      // Um lojista com catálogo existente não vê ação para criar outra loja.
      assert.equal(await page.getByRole("link", { name: "Configurar meu catálogo" }).count(), 0);
      assert.equal(await page.getByRole("combobox", { name: "Trocar loja" }).count(), 0);
      // Identity -> lifetime selection -> independent manual approval.
      const existingStores=fixtures.stores,existingSubscriptions=fixtures.subscriptions;
      const oldStep=existingStores[0].onboarding_step;
      fixtures.stores=[];fixtures.subscriptions=[];licenseActive=false;
      selection={required:true,mode:null,status:"none"};
      await page.goto(base+"/painel");
      await page.getByRole("heading",{name:"Qual é o nome da sua loja?",exact:true}).waitFor();
      await page.getByRole("textbox",{name:"Nome da loja",exact:true}).fill("Ateliê Aurora");
      await page.getByText("atelie-aurora.kataluu.com.br",{exact:true}).waitFor();
      assert.equal(await page.getByRole("button",{name:"Novo produto",exact:true}).count(),0);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      await auditOnboarding(page,width,"identity");
      if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+"/onboarding-identidade-"+width+".png",fullPage:true});
      await page.getByRole("button",{name:"Salvar e continuar",exact:true}).click();
      await page.getByRole("heading",{name:"Escolha seu plano vitalício",exact:true}).waitFor();
      assert.equal(fixtures.stores.length,1);assert.equal(fixtures.stores[0].slug,"atelie-aurora");
      assert.equal(identityCalls.length,1);
      assert.equal(await page.getByRole("button",{name:"Continuar",exact:true}).isDisabled(),true);
      assert.equal(await page.getByRole("radio",{name:/Loja virtual vitalícia/}).isEnabled(),true);
      assert.equal(await page.getByLabel("CPF ou CNPJ",{exact:true}).count(),0);
      assert.equal(await page.getByText(/sem mensalidade ou teste grátis/).count(),1);
      await page.getByRole("radio",{name:/Catálogo vitalício/}).check();
      await auditOnboarding(page,width,"lifetime-selection");
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+"/onboarding-plano-"+width+".png",fullPage:true});
      await page.getByRole("button",{name:"Continuar",exact:true}).click();
      await page.getByRole("heading",{name:"Licença pendente",exact:true}).waitFor();
      assert.deepEqual(planCalls,["catalog"]);
      for(const url of ["/onboarding","/painel?secao=produtos","/painel?secao=configuracao","/checkout"]){
        await page.goto(base+url);
        await page.getByRole("heading",{name:"Licença pendente",exact:true}).waitFor();
        for(const name of ["Publicar minha vitrine","Publicar alterações","Gerar código Pix"])assert.equal(await page.getByRole("button",{name,exact:true}).count(),0);
        assert.equal(await page.getByRole("link",{name:"Novo produto",exact:true}).count(),0);
        assert.equal(await page.getByRole("button",{name:/Conectar/}).count(),0);
      }
      assert.equal(fixtures.stores.length,1);assert.equal(publicationCalls.length,0);assert.equal(licenseActive,false);
      if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+"/onboarding-pendente-"+width+".png",fullPage:true});
      // Only the independent server fixture state grants access.
      licenseActive=true;selection={required:false,mode:"catalog",status:"active"};
      fixtures.stores[0].onboarding_step=6;
      await page.getByRole("button",{name:"Atualizar situação",exact:true}).click();
      await page.getByRole("heading",{name:"Visão geral",exact:true}).waitFor();
      await page.goto(base+"/painel?secao=produtos");
      await page.getByRole("button",{name:"Publicar minha vitrine",exact:true}).and(page.locator(":enabled")).waitFor();
      accountAllowed=false;
      await page.goto(base+"/painel?secao=produtos");
      // useSession signs out an account blocked without a billing lock.
      await page.getByRole("heading",{name:"Acesse seu painel",exact:true}).waitFor();
      assert.ok(accountGuardCalls.includes(false),"server guard denied account");
      assert.equal(await page.getByRole("link",{name:"Novo produto",exact:true}).count(),0);
      assert.equal(await page.getByRole("button",{name:"Publicar minha vitrine",exact:true}).count(),0);
      accountAllowed=true;fixtures.stores[0].suspended_at="2026-12-14T12:00:00Z";
      await page.goto(base+"/painel?secao=configuracao");
      await page.getByRole("heading",{name:"Loja suspensa",exact:true}).waitFor();
      assert.equal(await page.getByRole("button",{name:"Publicar alterações",exact:true}).count(),0);
      fixtures.stores=existingStores;fixtures.subscriptions=existingSubscriptions;fixtures.stores[0].onboarding_step=oldStep;
      await page.goto(base+"/painel");
      await page.getByRole("heading",{name:"Visão geral",exact:true}).waitFor();
      console.log("ONBOARDING_JOURNEY_PASS",width);
      if(process.env.MISSION01_ONBOARDING_ONLY==="1"){await page.close();continue;}
      // Scripts injetados via addScriptTag não sobrevivem à navegação.
      await page.addScriptTag({ content: axe.source });
      await page.getByRole("link",{name:"Novo produto"}).click();
      await page.getByRole("heading",{name:"Novo produto"}).waitFor();
       if(expandedAccessibility)await auditOnboarding(page,width,"produto-editor");
      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/editor-produto-${width}.png`, fullPage: true});
      const name = page.getByRole("textbox", { name: "Nome", exact: true });
      assert.ok((await name.boundingBox()).width >= Math.min(420, Math.max(240, width - 370)), "O campo Nome deve ocupar a coluna");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      recordViolations(width,"produto-editor-base",await page.evaluate(async () => (await axe.run()).violations.map(item=>({id:item.id,nodes:item.nodes.map(node=>({target:node.target,summary:node.failureSummary}))}))));
      await name.fill("Produto de teste");
      await page.getByRole("complementary", { name: "Prévia da capa" }).getByText("Produto de teste", { exact: true }).waitFor();
      const editor = page.getByRole("navigation", { name: "Seções do editor" });
      await editor.getByRole("button", { name: "Fotos", exact: true }).click();
      await page.getByLabel("Enviar fotos", { exact: true }).waitFor();
      if(expandedAccessibility)await auditOnboarding(page,width,"produto-fotos");
      await page.getByRole("button", { name: "Salvar produto", exact: true }).click();
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("name")), "price");
      await editor.getByRole("button", { name: "Informações", exact: true }).click();
      assert.equal(await name.inputValue(), "Produto de teste");
      await page.getByRole("checkbox", { name: /escolher tamanho/ }).check();
      await editor.getByRole("button", { name: "Variações", exact: true }).click();
      await page.getByRole("button", { name: "Adicionar Tamanho" }).click();
      const sizes = page.getByRole("dialog", { name: "Escolher tamanhos" });
      for (const size of ["P", "M"]) await sizes.getByRole("button", { name: size, exact: true }).click();
      if(expandedAccessibility)await auditOnboarding(page,width,"produto-tamanhos-selecionados");
      await sizes.getByRole("button", { name: "Confirmar" }).click();
      await page.getByRole("button", { name: "Adicionar Cor" }).click();
      const colors = page.getByRole("dialog", { name: "Escolher cores" });
      for (const color of ["Preto", "Branco"]) await colors.getByRole("button", { name: color, exact: true }).click();
      if(expandedAccessibility)await auditOnboarding(page,width,"produto-cores-selecionadas");
      await colors.getByRole("button", { name: "Confirmar" }).click();
      await page.getByRole("button", { name: "Gerar combinações" }).click();
      const combinationSummary=page.locator(".variant-summary").filter({hasText:/^Combinações \(4\) · Estoque total: 0$/});
      await combinationSummary.waitFor();
      assert.equal(await combinationSummary.count(),1,"Quatro combinações geradas com estoque inicial zero");
      if(expandedAccessibility){
       await page.locator(".variant-summary").filter({hasText:"Combinações"}).waitFor();
       assert.equal(await page.locator(".variant-summary").evaluate(el=>el.tagName),"P");
       assert.equal(await page.locator(".variant-editor h3").count(),0,"Resumo não deve criar heading artificial");
       await auditOnboarding(page,width,"produto-variacoes");
      }
      const variantStocks = page.getByRole("spinbutton", { name: /^Estoque de / });
      assert.deepEqual(await variantStocks.all().then(fields => Promise.all(fields.map(field => field.inputValue()))), ["", "", "", ""]);
      await page.getByRole("spinbutton", { name: "Estoque por variação" }).fill("12");
      await page.getByRole("button", { name: "Aplicar estoque a todas" }).click();
      assert.deepEqual(await variantStocks.all().then(fields => Promise.all(fields.map(field => field.inputValue()))), ["12", "12", "12", "12"]);
      await page.locator(".variant-summary").filter({hasText:/^Combinações \(4\) · Estoque total: 48$/}).waitFor();
      await variantStocks.first().fill("0");
      assert.equal(await variantStocks.first().inputValue(), "0");
      await editor.getByRole("button", { name: "Preços", exact: true }).click();
      await page.locator('input[name="price"]').fill("24.90");
      if(expandedAccessibility)await auditOnboarding(page,width,"produto-precos");
      await page.getByRole("button", { name: "Próximo", exact: true }).click();
      await page.reload();
      await page.getByRole("heading", { name: "Novo produto" }).waitFor();
      assert.deepEqual(await variantStocks.all().then(fields => Promise.all(fields.map(field => field.inputValue()))), ["0", "12", "12", "12"]);
      await editor.getByRole("button", { name: "Preços", exact: true }).click();
      assert.equal(await page.locator('input[name="price"]').inputValue(), "24.90");

      await openMerchantNavigation(page);
      const active = page.getByRole("navigation", { name: "Operação da loja" }).locator('[aria-current="page"]');
      assert.equal(await active.count(),1);
      assert.equal((await active.innerText()).trim(),"Produtos");
      const orderGroup=page.getByRole("navigation",{name:"Operação da loja"}).getByRole("button",{name:"Pedidos",exact:true});
      if(await orderGroup.getAttribute("aria-expanded")==="false")await orderGroup.click();
      await page.getByRole("navigation",{name:"Operação da loja"}).getByRole("link",{name:"Pedidos",exact:true}).click();
      await page.getByText("Nenhum pedido recebido.").waitFor();
       if(expandedAccessibility){
        await page.locator(".orders-empty>strong").waitFor();
        assert.equal(await page.locator(".orders-empty :is(h1,h2,h3,h4,h5,h6)").count(),0);
        await auditOnboarding(page,width,"pedidos-vazio");
       }
      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/pedidos-${width}.png`, fullPage: true});
      await openMerchantNavigation(page);
      const productGroup=page.getByRole("navigation",{name:"Operação da loja"}).getByRole("button",{name:"Produtos",exact:true});
      if(await productGroup.getAttribute("aria-expanded")==="false")await productGroup.click();
      await page.getByRole("navigation",{name:"Operação da loja"}).getByRole("link",{name:"Produtos",exact:true}).click();
      await page.getByRole("rowheader",{name:"Vaso"}).waitFor();
      const productFilters = page.locator(".vt-filter-strip");
      // Measure all controls in one layout frame: the shell has a 440ms entrance animation.
      const filterBoxes = await productFilters.locator("input, select").evaluateAll(fields =>
        fields.map(field => { const {x,y,width,height}=field.getBoundingClientRect(); return {x,y,width,height}; })
      );
      if (width >= 1024) {
        assert.ok(filterBoxes.every(box => Math.abs(box.y - filterBoxes[0].y) < 2), "Filtros de produto desalinhados em "+width+"px: "+JSON.stringify(filterBoxes));
      } else if (width === 390) {
        // Search on the first row, category and sorting on the second.
        assert.equal(filterBoxes.length,3);
        assert.ok(filterBoxes.every(b=>b.width>0&&b.height>=44&&b.x>=0&&b.x+b.width<=width+1));
        const [search,category,sort]=filterBoxes;
        assert.ok(category.y>=search.y+search.height-1);
        assert.ok(Math.abs(category.y-sort.y)<2&&sort.x>=category.x+category.width-1);
      }

      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/produtos-${width}.png`, fullPage: true});
      if(expandedAccessibility){
        const rowPhoto=page.locator(".vt-product-list .vt-item-name img").first();
        await rowPhoto.waitFor();
        assert.equal(await rowPhoto.getAttribute("alt"),"","Nome do produto já é texto da célula");
        await auditOnboarding(page,width,"produtos-lista");
        await page.goto(base+"/painel?secao=estoque");
        await page.getByRole("heading",{name:"Saldos por variação",exact:true}).waitFor();
        await auditOnboarding(page,width,"estoque");
        const availability=page.getByRole("group",{name:"Disponibilidade em estoque",exact:true});
        for(const name of ["Sem estoque","Em estoque","Todas"]){
          const button=availability.getByRole("button",{name,exact:true});
          await button.click();
          assert.equal(await button.getAttribute("aria-pressed"),"true");
          await auditOnboarding(page,width,"estoque-filtro-"+name);
        }
      }
       // Domain: a bare registered address is explicitly normalized, inactive access preparation
      // never reserves a hostname, paid setup proceeds to DNS and verified HTTPS.
      await page.goto(base+"/painel?secao=dominio");
      const domainPage=page.locator(".integration-workspace");
      await domainPage.getByRole("button",{name:"Ver instruções DNS",exact:true}).waitFor();
       if(expandedAccessibility)await auditOnboarding(page,width,"dominio");
      await domainPage.getByRole("button",{name:"Ver instruções DNS",exact:true}).click();
      await domainPage.getByRole("alert").waitFor();
      await domainPage.getByRole("textbox",{name:/Domínio/}).fill("exemplo-loja.com.br");
      await domainPage.getByText("www.exemplo-loja.com.br",{exact:true}).waitFor();
      await domainPage.getByRole("button",{name:"Ver instruções DNS",exact:true}).click();
      await domainPage.getByRole("heading",{name:"2. Registros DNS para preparar"}).waitFor();
      assert.equal(domainCalls.length,0,"inactive access preview must not reserve");
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      domainAllowed=true;
      await domainPage.getByRole("button",{name:"Atualizar situação do domínio"}).click();
      await domainPage.getByRole("button",{name:"Conectar domínio",exact:true}).click();
      await domainPage.getByRole("heading",{name:"2. Configure seu DNS"}).waitFor();
      assert.equal(domainCalls.length,1);
      await domainPage.getByRole("button",{name:"Verificar DNS e HTTPS"}).click();
      await domainPage.locator('a[href="https://www.exemplo-loja.com.br"]').waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      await domainPage.getByRole("button",{name:"Desconectar domínio",exact:true}).click();
      await domainPage.getByRole("button",{name:"Confirmar desconexão",exact:true}).click();
      await domainPage.getByRole("button",{name:"Reconectar e verificar"}).waitFor();
      assert.deepEqual(domainCalls.map(x=>x.action),["reserve","verify","detach"]);
      // Configuração essencial do catálogo é independente da aparência e persiste por etapa.
      await page.goto(base + "/painel?secao=configurar-loja");
      const setup=page.locator(".basic-setup");
      await setup.getByRole("heading",{name:"Configurar catálogo",exact:true}).waitFor();
       if(expandedAccessibility)await auditOnboarding(page,width,"configurar-catalogo-identidade");
      await setup.getByLabel("Nome da loja",{exact:true}).fill("Loja configurada");
      await setup.getByLabel(/WhatsApp \(obrigatório\)/).fill("(62) 99999-9999");
      await setup.getByRole("button",{name:"Salvar e continuar"}).click();
      await setup.getByRole("heading",{name:"Pagamento",exact:true}).waitFor();
       if(expandedAccessibility)await auditOnboarding(page,width,"configurar-catalogo-pagamento");
      assert.equal(fixtures.stores[0].draft.whatsapp,"5562999999999");
      assert.equal(fixtures.stores[0].draft.name,"Loja configurada");
      assert.equal(await setup.getByRole("heading",{name:"Contas conectadas"}).count(),0);
      await setup.getByRole("button",{name:"Salvar e continuar"}).click();
      await setup.getByRole("heading",{name:"Entrega e retirada",exact:true}).first().waitFor();
       if(expandedAccessibility)await auditOnboarding(page,width,"configurar-catalogo-entrega");
      await setup.getByRole("button",{name:"Salvar e continuar"}).click();
      await setup.getByRole("heading",{name:"Revisão",exact:true}).waitFor();
      assert.equal(await setup.getByText("Combinado pelo WhatsApp",{exact:true}).count(),1);
       if(expandedAccessibility)await auditOnboarding(page,width,"configurar-catalogo-revisao");
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      fixtures.stores[0].sales_mode="storefront";
      await page.goto(base + "/painel?secao=configurar-loja");
      await setup.getByRole("heading",{name:"Configurar loja",exact:true}).waitFor();
       if(expandedAccessibility)await auditOnboarding(page,width,"configurar-loja-identidade");
      await setup.getByRole("button",{name:"Salvar e continuar"}).click();
      await setup.getByRole("heading",{name:"Mercado Pago",exact:true}).waitFor();
       if(expandedAccessibility)await auditOnboarding(page,width,"configurar-loja-pagamento");
      assert.equal(await setup.getByRole("heading",{name:"Melhor Envio",exact:true}).count(),0);
      await setup.getByRole("button",{name:"Salvar e continuar"}).click();
      await setup.getByRole("heading",{name:"Melhor Envio",exact:true}).waitFor();
       if(expandedAccessibility)await auditOnboarding(page,width,"configurar-loja-frete");
      await setup.getByLabel("CEP de origem",{exact:true}).fill("74000000");
      await setup.getByRole("button",{name:"Salvar e continuar"}).click();
      await setup.getByRole("heading",{name:"Revisão",exact:true}).waitFor();
      assert.equal(fixtures.stores[0].draft.settings.originPostalCode,"74000000");
       if(expandedAccessibility)await auditOnboarding(page,width,"configurar-loja-revisao");
      fixtures.stores[0].sales_mode="catalog";
      await page.goto(base + "/painel?secao=faturamento");
      await page.getByRole("heading",{name:"Financeiro do catálogo",exact:true}).waitFor();
      await page.getByRole("rowheader",{name:"Embalagens",exact:true}).waitFor();
      if(expandedAccessibility){
        const expenses=page.getByRole("table",{name:"Despesas do catálogo"});
        const row=expenses.getByRole("row").filter({has:page.getByRole("rowheader",{name:"Embalagens",exact:true})});
        await row.waitFor();
        assert.equal(await expenses.getByRole("columnheader").count(),5);
        assert.equal(await row.getByRole("cell").count(),4);
        await row.getByRole("button",{name:"Editar",exact:true}).waitFor();
        await row.getByRole("button",{name:"Marcar como paga",exact:true}).waitFor();
        if(width<=768){
          const geometry=await row.evaluate(el=>{
            const rect=el.getBoundingClientRect(), cells=[...el.querySelectorAll("th,td")];
            const actions=[...el.querySelectorAll("button")];
            return {rowWidth:rect.width,contained:cells.every(c=>{const r=c.getBoundingClientRect();return r.left>=rect.left-1&&r.right<=rect.right+1&&r.width>=100;}),scroll:el.scrollWidth<=el.clientWidth+1,actions:actions.map(a=>{const r=a.getBoundingClientRect();return {w:r.width,h:r.height,within:r.left>=rect.left-1&&r.right<=rect.right+1}})};
          });
          assert.ok(geometry.contained&&geometry.scroll,JSON.stringify(geometry));
          assert.ok(geometry.actions.every(a=>a.w>=44&&a.h>=44&&a.within),JSON.stringify(geometry));
        }
        await row.getByRole("button",{name:"Editar",exact:true}).click();
        const expenseEdit=page.getByRole("dialog",{name:"Editar despesa"});
        await expenseEdit.waitFor();
        assert.equal(await expenseEdit.getByLabel("Descrição").inputValue(),"Embalagens");
        await expenseEdit.getByRole("button",{name:"Cancelar",exact:true}).click();
        await expenseEdit.waitFor({state:"hidden"});
        await row.getByRole("button",{name:"Marcar como paga",exact:true}).click();
        const expensePayment=page.getByRole("dialog",{name:"Confirmar pagamento"});
        await expensePayment.waitFor();
        await expensePayment.getByRole("button",{name:"Cancelar",exact:true}).click();
        await expensePayment.waitFor({state:"hidden"});
      }
       if(process.env.F04B_EXPECT_TAILADMIN==="1")await auditOnboarding(page,width,"financeiro-catalogo");
      await page.getByText("Faturamento total no período",{exact:true}).waitFor();
      assert.match(await page.locator(".finance-metrics").innerText(),/60,00/);
      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/faturamento-${width}.png`, fullPage: true});
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      if(expandedAccessibility){
        await page.goto(base+"/painel?secao=catalogo-config");
        await page.getByRole("heading",{name:"Pagamento e recebimento pelo WhatsApp",exact:true}).waitFor();
        await auditOnboarding(page,width,"catalogo-config");
      }
      fixtures.stores[0].sales_mode = "storefront";
      await page.goto(base+"/painel?secao=faturamento");
      await page.getByRole("heading",{name:"Vendas confirmadas",exact:true}).waitFor();
      await page.getByRole("rowheader",{name:"WhatsApp"}).waitFor();
       if(process.env.F04B_EXPECT_TAILADMIN==="1")await auditOnboarding(page,width,"financeiro-loja");
      assert.match(await page.locator(".finance-metrics").innerText(),/60,00/);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      if(process.env.UI_SCREENSHOTS)await page.screenshot({path:`${process.env.UI_SCREENSHOTS}/faturamento-loja-${width}.png`,fullPage:true});
      await page.goto(base + "/painel?secao=configuracao");
      await page.getByRole("heading", { name: "Configurações gerais", exact: true }).waitFor();
      const settingsTabs = page.getByRole("tablist", { name: "Áreas de configuração" });
      assert.equal(await settingsTabs.getByRole("tab",{name:"Integrações"}).count(),0);
      await settingsTabs.getByRole("tab",{name:"Dados e contatos"}).click();
      await page.getByRole("heading",{name:"Dados e informações da empresa"}).waitFor();
      assert.equal(await page.getByRole("heading",{name:"Meios de pagamento",exact:true}).count(),0);
      await openMerchantNavigation(page);
      const nav=page.getByRole("navigation",{name:"Operação da loja"});
      assert.equal(await nav.getByRole("button",{name:"Integrações",exact:true}).count(),0);
      assert.equal(await nav.locator('a[href*="secao=ia"]').count(),0);
      assert.equal(await nav.locator('a[href*="secao=marketplaces"]').count(),0);
      assert.equal(await nav.locator('a[href*="secao=dominio"]').count(),1);
      const shopGroup=nav.getByRole("button",{name:"Minha loja",exact:true});
      if(await shopGroup.getAttribute("aria-expanded")==="false")await shopGroup.click();
      await nav.getByRole("link",{name:"Conectar pagamento e frete",exact:true}).click();
      await page.waitForURL(url=>url.searchParams.get("secao")==="loja-integracoes");
      const connections=page.getByRole("region",{name:"Integrações",exact:true});
      await connections.waitFor();
      await connections.getByText("Status atualizado",{exact:true}).waitFor();
       if(process.env.F04B_EXPECT_TAILADMIN==="1")await auditOnboarding(page,width,"integracoes");
      assert.equal(await connections.getByRole("heading",{name:"Mercado Pago",exact:true}).count(),1);
      assert.equal(await connections.getByRole("heading",{name:"Melhor Envio",exact:true}).count(),1);
      assert.equal(await connections.getByText("Não conectada",{exact:true}).count(),2);
      await page.getByRole("button",{name:"Conectar",exact:true}).first().waitFor();
      assert.equal(await page.getByRole("button", { name: "Conectar", exact: true }).count(), 2);
      assert.equal(await page.getByRole("heading", { name: "Aparência", exact: true }).isVisible(), false);
      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/integracoes-${width}.png`, fullPage: true});
      fixtures.commerce_connection_status=[{provider:"mercadopago",connected_at:"2026-12-02T12:00:00Z",expires_at:"2099-01-01T12:00:00Z"}];
      await page.route("**/api/integrations/start",route=>{
        assert.equal(route.request().method(),"POST");
        assert.equal(route.request().headers().authorization,"Bearer test-token");
        assert.deepEqual(route.request().postDataJSON(),{provider:"mercadopago",storeId:"demo-shop",action:"check"});
        return route.fulfill({json:{connected:true,environment:"sandbox",checkedAt:"2026-12-03T12:00:00Z"}});
      });
      await page.reload();
      const mp=connections.locator("article").filter({has:page.getByRole("heading",{name:"Mercado Pago",exact:true})});
      await connections.getByText("Status atualizado",{exact:true}).waitFor();
       if(process.env.F04B_EXPECT_TAILADMIN==="1")await auditOnboarding(page,width,"integracoes");
      await mp.getByText("Conta conectada",{exact:true}).waitFor();
      await mp.getByRole("button",{name:"Testar conexão",exact:true}).click();
      await mp.getByText("Acesso verificado · Ambiente de teste",{exact:true}).waitFor();
      assert.equal(await connections.getByText("Não conectada",{exact:true}).count(),1);
      await page.unroute("**/api/integrations/start");
      fixtures.commerce_connection_status=[];
      await page.reload();
      await connections.getByText("Status atualizado",{exact:true}).waitFor();
       if(process.env.F04B_EXPECT_TAILADMIN==="1")await auditOnboarding(page,width,"integracoes");
      assert.equal(await connections.getByRole("button",{name:"Conectar",exact:true}).count(),2);
      await checkMarketplaceStandby(page,base,width);
      if(expandedAccessibility){
        await auditOnboarding(page,width,"marketplaces-standby");
        for(const [section,heading] of [["contas-pagar","Financeiro do catálogo"],["loja-config","Meios de pagamento da loja virtual"],["loja-frete","Como finalizar os pedidos"]]){
          await page.goto(base+"/painel?secao="+section);
          await page.getByRole("heading",{name:heading,exact:true,level:2}).waitFor();
          if(section==="loja-frete"){
            const store=fixtures.stores[0],draftBefore=structuredClone(store.draft),publishedBefore=structuredClone(store.published);
            const modeGroup=page.getByRole("group",{name:"Modo do checkout",exact:true});
            const paymentOnly=modeGroup.getByRole("radio",{name:/^Só pagamento/});
            const paymentShipping=modeGroup.getByRole("radio",{name:/^Pagamento e frete/});
            const whatsappMode=modeGroup.getByRole("radio",{name:/^Finalizar pelo WhatsApp/});
            await paymentOnly.waitFor();
            await page.waitForFunction(()=>[...document.querySelectorAll('input[name="delivery-mode"]')].length===3&&[...document.querySelectorAll('input[name="delivery-mode"]')].every(el=>!el.disabled&&!el.closest("fieldset").disabled));
            const saveMode=page.getByRole("button",{name:"Salvar modo do checkout",exact:true});
            assert.equal(await saveMode.isDisabled(),true,"sem seleção não existe alteração a salvar");
            assert.equal(await paymentOnly.isChecked(),false);
            assert.equal(await paymentShipping.isChecked(),false);
            assert.equal(await whatsappMode.isChecked(),false);
            await page.getByRole("heading",{name:"Disponibilidade do checkout",exact:true}).waitFor();
            await page.getByRole("heading",{name:"Origem dos pedidos",exact:true}).waitFor();
            await page.getByRole("heading",{name:"Peso e dimensões dos produtos",exact:true}).waitFor();
            assert.equal(await page.getByLabel("CEP de onde os pedidos serão enviados").inputValue(),"74000000");
            await page.getByRole("switch",{name:/Retirada na loja/}).waitFor();
            await page.getByRole("searchbox",{name:"Buscar produto",exact:true}).waitFor();
            await paymentOnly.check();
            await auditOnboarding(page,width,"loja-frete-so-pagamento");
            await saveMode.click();
            await page.getByText("Modo do checkout salvo.",{exact:true}).waitFor();
            assert.deepEqual(checkoutModeCalls.at(-1),{shop:store.id,mode:"payment_only",expected_mode:null});
            assert.equal(store.checkout_delivery_mode,"payment_only");
            assert.deepEqual(store.draft,draftBefore);
            assert.deepEqual(store.published,publishedBefore);
            await page.reload();
            await paymentOnly.waitFor();
            await page.waitForFunction(()=>document.querySelector('input[name="delivery-mode"][value="payment_only"]')?.checked===true);
            assert.equal(await saveMode.isDisabled(),true,"modo persistido não pode gerar gravação redundante");
            await page.route("**/api/storefront/readiness?**",route=>{
              const req=route.request();
              assert.equal(req.method(),"GET");
              assert.equal(req.headers().authorization,"Bearer test-token");
              assert.equal(new URL(req.url()).searchParams.get("storeId"),store.id);
              assert.equal(store.checkout_delivery_mode,"payment_only");
              return route.fulfill({json:{enabled:true,deliveryReady:true,readyToSell:true,pickup:true,shipping:false,manualDelivery:true,blockers:[],notices:[],providerChecks:[{provider:"mercadopago",state:"operational",message:"Conta verificada no provedor. Nenhuma cobrança ou compra de frete foi realizada."},{provider:"melhorenvio",state:"not_required",message:"Opcional no modo Só pagamento."}]}});
            });
            await page.getByRole("button",{name:"Verificar minha loja",exact:true}).click();
            await page.getByText("Melhor Envio: Opcional no modo Só pagamento.",{exact:true}).waitFor();
            await auditOnboarding(page,width,"loja-frete-disponibilidade");
            await page.unroute("**/api/storefront/readiness?**");
            await paymentShipping.check();
            await auditOnboarding(page,width,"loja-frete-pagamento-e-frete");
            await saveMode.click();
            await page.getByText("Modo do checkout salvo.",{exact:true}).waitFor();
            assert.deepEqual(checkoutModeCalls,[{shop:store.id,mode:"payment_only",expected_mode:null},{shop:store.id,mode:"payment_and_shipping",expected_mode:"payment_only"}]);
            assert.equal(store.checkout_delivery_mode,"payment_and_shipping");
            assert.deepEqual(store.draft,draftBefore);
            assert.deepEqual(store.published,publishedBefore);
            await page.reload();
            await page.waitForFunction(()=>document.querySelector('input[name="delivery-mode"][value="payment_and_shipping"]')?.checked===true);
            assert.equal(await saveMode.isDisabled(),true);
            if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+"/loja-frete-"+width+".png",fullPage:true});
            // Published contact is a precondition of this mode, not a mutation by the mode RPC.
            const originalPublished=structuredClone(store.published);
            store.published={...structuredClone(store.published??store.draft),whatsapp:""};
            await whatsappMode.check();
            await saveMode.click();
            await page.getByText(/Salve o número do WhatsApp em Configurações gerais/).waitFor();
            assert.equal(store.checkout_delivery_mode,"payment_and_shipping");
            store.published={...store.published,whatsapp:"5562999999999"};
            const validPublished=structuredClone(store.published);
            await saveMode.click();
            await page.getByText("Modo do checkout salvo.",{exact:true}).waitFor();
            await page.getByRole("heading",{name:"Pedidos pelo WhatsApp",exact:true}).waitFor();
            assert.equal(await page.getByRole("heading",{name:"Disponibilidade do checkout",exact:true}).count(),0);
            assert.equal(await page.getByRole("heading",{name:"Origem dos pedidos",exact:true}).count(),0);
            await page.getByRole("heading",{name:"Peso e dimensões dos produtos",exact:true}).waitFor();
            assert.deepEqual(checkoutModeCalls.at(-1),{shop:store.id,mode:"whatsapp",expected_mode:"payment_and_shipping"});
            assert.deepEqual(store.published,validPublished);
            assert.deepEqual(store.draft,draftBefore);
            await page.reload();
            await page.waitForFunction(()=>document.querySelector('input[name="delivery-mode"][value="whatsapp"]')?.checked===true);
            await page.getByRole("heading",{name:"Pedidos pelo WhatsApp",exact:true}).waitFor();
            assert.equal(await saveMode.isDisabled(),true);
            await auditOnboarding(page,width,"loja-frete-whatsapp");
            if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+"/loja-frete-whatsapp-"+width+".png",fullPage:true});
            await page.goto(base+"/painel?secao=loja-config");
            await page.getByRole("heading",{name:"Pagamento e recebimento pelo WhatsApp",exact:true}).waitFor();
            await auditOnboarding(page,width,"loja-config-whatsapp");
            await page.goto(base+"/painel?secao=loja-frete");
            await paymentShipping.check();
            await saveMode.click();
            await page.getByText("Modo do checkout salvo.",{exact:true}).waitFor();
            await page.getByRole("heading",{name:"Origem dos pedidos",exact:true}).waitFor();
            assert.deepEqual(checkoutModeCalls.at(-1),{shop:store.id,mode:"payment_and_shipping",expected_mode:"whatsapp"});
            assert.deepEqual(store.published,validPublished);
            store.published=originalPublished;
            assert.deepEqual(store.published,publishedBefore);
          }
          await auditOnboarding(page,width,section);
        }
      }
      await page.goto(base+"/painel?secao=marketing");
      await page.getByRole("heading",{name:"Campanhas e cupons",exact:true}).waitFor();
       if(expandedAccessibility)await auditOnboarding(page,width,"cupons");
      await page.getByRole("button",{name:"Novo cupom",exact:true}).click();
      await page.getByLabel("Código",{exact:true}).waitFor();
      const couponCode=page.getByLabel("Código",{exact:true});
      assert.match(await couponCode.ariaSnapshot(),/textbox "Código"/);
      assert.equal(await couponCode.evaluate(el=>el.getAttribute("aria-describedby").split(/\s+/).map(id=>document.getElementById(id)?.textContent).join(" ")),"De 3 a 32 caracteres: letras, números, hífen ou sublinhado.");
      await couponCode.fill("TESTE");
      assert.equal(await couponCode.inputValue(),"TESTE");
      await couponCode.fill("");
      assert.equal(await couponCode.inputValue(),"");
      await verifyFieldAccessibility(browser,width);
       if(expandedAccessibility)await auditOnboarding(page,width,"cupom-formulario");
      await page.goto(base+"/painel?secao=compras");
      await page.getByRole("heading",{name:"Compras e fornecedores",exact:true}).last().waitFor();
       if(expandedAccessibility)await auditOnboarding(page,width,"compras");
      await page.getByRole("button",{name:"Fornecedores",exact:true}).click();
      await page.getByRole("button",{name:"Novo fornecedor",exact:true}).click();
      await page.getByLabel("Nome",{exact:true}).waitFor();
      if(expandedAccessibility)await auditOnboarding(page,width,"fornecedor-formulario");
      await page.goto(base+"/painel?secao=configuracao");
      await page.getByRole("heading", { name: "Aparência", exact: true }).waitFor();
      fixtures.stores[0].sales_mode = "catalog";
      await page.goto(base + "/painel?secao=configuracao");
      await page.getByRole("heading", { name: "Aparência", exact: true }).waitFor();
      const preview = page.getByRole("complementary", { name: "Prévia da vitrine" });
      await preview.getByText("Vaso", { exact: true }).waitFor();
      if (process.env.APPEARANCE_SCREENSHOTS) {
        await page.screenshot({ path: `${process.env.APPEARANCE_SCREENSHOTS}/aparencia-${width}.png`, fullPage: true });
      }
      const layout = page.getByRole("group", { name: "Layout da vitrine" });
      assert.deepEqual(await layout.getByRole("radio").all().then(radios => Promise.all(radios.map(radio => radio.evaluate(input => input.labels[0].textContent.trim())))), ["Moda", "Catálogo clássico", "Vitrine V2"]);
      await layout.getByRole("radio", { name: "Moda", exact: true }).check();
      await layout.getByRole("button",{name:"Ver prévia na minha vitrine",exact:true}).click();
      const layoutPreview=page.getByRole("region",{name:"Prévia do layout Moda",exact:true});
      await layoutPreview.getByText("Vaso",{exact:true}).waitFor();
      assert.equal(await layoutPreview.evaluate(el=>el.scrollWidth),await layoutPreview.evaluate(el=>el.clientWidth));
      await layout.getByRole("button",{name:"Computador",exact:true}).click();
      assert.equal(await layoutPreview.getAttribute("data-view"),"desktop");
      if(process.env.UI_SCREENSHOTS)await layoutPreview.screenshot({path:process.env.UI_SCREENSHOTS+"/onboarding-layout-"+width+".png"});
      await layout.getByRole("button",{name:"Fechar prévia",exact:true}).click();
      await layoutPreview.waitFor({state:"hidden"});
      assert.equal(await layout.getByRole("link", { name: "Ver demo de Moda" }).getAttribute("href"), "/loja/~colecoes");
      await preview.getByRole("button", { name: "Desktop" }).click();
      const fashionPreview=preview.locator('[data-storefront="colecoes"]');
      await fashionPreview.waitFor();
      assert.equal(await preview.locator(".appearance-preview-window").getAttribute("data-view"),"desktop");
      await fashionPreview.getByText("Vaso",{exact:true}).waitFor();
      assert.equal(await fashionPreview.getByRole("navigation",{name:"Categorias",exact:true}).count(),0,"não inventar categorias quando o produto não tem categoria");
      await page.getByRole("textbox", { name: "Nome", exact: true }).fill("Nova vitrine");
      await fashionPreview.locator(".seg-logo").getByText("Nova vitrine",{exact:true}).waitFor();
      await page.addScriptTag({ content: axe.source });
      recordViolations(width,"aparencia-previa",await page.evaluate(async () => (await axe.run()).violations.map(item=>({id:item.id,nodes:item.nodes.map(node=>({target:node.target,summary:node.failureSummary}))}))));
      for (const [path, label] of [
        ["/painel?secao=clientes", "Buscar por nome"],
        ["/painel?secao=configuracao", "Nome"],
        ["/painel?secao=categorias", "Buscar categorias"],
        ["/painel?secao=importar", "Arquivo de backup"],
        ["/acesso?modo=recuperar", "E-mail"],
        ["/conta", "Novo endereço de e-mail"],
      ]) {
        await page.goto(base + path);
        const field = page.getByLabel(label, { exact: true });
        await field.waitFor();
        if (process.env.UI_SCREENSHOTS) {
          const area = path.startsWith("/painel?secao=") ? path.split("=").at(-1) : null;
          if (["clientes","categorias","importar"].includes(area)) {
            await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/${area}-${width}.png`, fullPage: true});
          }
        }
        if(expandedAccessibility){
          await auditOnboarding(page,width,path);
          if(path.startsWith("/painel?secao=")){
            const globalSearch=page.getByRole("search",{name:"Navegação por seções do painel",exact:true});
            if(width>=1280){
              await globalSearch.waitFor();
              const query=globalSearch.getByRole("textbox",{name:"Buscar no painel",exact:true});
              await query.fill("Produtos");
              await globalSearch.getByRole("link",{name:"Produtos",exact:true}).waitFor();
              await auditOnboarding(page,width,path+"-busca-global");
              await query.press("Escape");
              assert.equal(await query.inputValue(),"");
            }else assert.equal(await globalSearch.isVisible(),false);
          }
          if(path==="/painel?secao=clientes"){
            const customersSearch=page.getByRole("search",{name:"Busca de clientes da loja",exact:true});
            await customersSearch.getByLabel("Buscar por nome",{exact:true}).waitFor();
          }
          if(path==="/painel?secao=importar"){
            const step=page.locator('.vt-import-steps [aria-current="step"]');
            assert.equal(await step.innerText(),"Selecionar arquivo");
            await field.focus();
            await auditOnboarding(page,width,"importacao-foco");
            await field.setInputFiles({name:"acessibilidade.csv",mimeType:"text/csv",buffer:Buffer.from("nome;preco;estoque\nProduto de teste;19,90;1")});
            await page.getByText("Arquivo verificado",{exact:true}).waitFor();
            assert.equal(await step.innerText(),"Conferir e importar");
            await auditOnboarding(page,width,"importacao-conferencia");
            if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+"/importacao-conferencia-"+width+".png",fullPage:true});
            // Restore the original file-input state without committing any import.
            await page.reload();
            await field.waitFor();
          }
        }
         assert.ok((await field.boundingBox()).width >= 200, path + " tem campo estreito");
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, path + " tem rolagem lateral");
        if (process.env.UI_SCREENSHOTS && ["/acesso?modo=recuperar","/conta","/checkout"].includes(path)) {
          await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/${path.includes("acesso") ? "acesso" : path.slice(1)}-${width}.png`, fullPage: true});
        }
      }
      // Retired merchant checkout must redirect, never solicit recurring payment.
      await page.goto(base+"/checkout");
      await page.getByRole("heading",{name:"Visão geral",exact:true}).waitFor();
      assert.equal(new URL(page.url()).pathname,"/painel");
      assert.equal(await page.getByRole("button",{name:"Gerar código Pix",exact:true}).count(),0);
      assert.deepEqual(retiredCalls,[]);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      fixtures.stores[0].onboarding_step=7;
      await page.goto(base + "/painel?secao=previa");
      await page.getByRole("heading", { name: "Veja sua loja pelos olhos do cliente" }).waitFor();
      const publicNav=page.locator('nav[aria-label="Operação da loja"] a').filter({hasText:"Minha vitrine"});
      assert.equal(await publicNav.getAttribute("href"),"https://demo-shop.kataluu.com.br/");
      const publicLinks = page.locator('a[href="https://demo-shop.kataluu.com.br/"]');
      assert.ok(await publicLinks.count() >= 2);
      for (const link of await publicLinks.all()) assert.equal(new URL(await link.getAttribute("href")).hostname,"demo-shop.kataluu.com.br");
      const device = page.getByRole("group", { name: "Largura da visualização" });
      await device.getByRole("button", { name: "Celular" }).click();
      assert.equal(await page.locator(".store-preview-stage").getAttribute("data-device"), "mobile");
       if(expandedAccessibility)await auditOnboarding(page,width,"previa-mobile");
      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/minha-vitrine-${width}.png`, fullPage:true});
      await device.getByRole("button", { name: "Desktop" }).click();
      assert.equal(await page.locator(".store-preview-stage").getAttribute("data-device"), "desktop");
       if(expandedAccessibility)await auditOnboarding(page,width,"previa-desktop");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      // Layout is now configured in the paid panel, not an obsolete pre-payment wizard.
      await page.goto(base+"/painel?secao=configuracao");
      const layoutPicker=page.getByRole("group",{name:"Layout da vitrine",exact:true});
      await layoutPicker.getByRole("radio",{name:"Catálogo clássico",exact:true}).check();
      await page.getByRole("button",{name:"Publicar alterações",exact:true}).click();
      await page.getByText("Publicado com sucesso",{exact:true}).waitFor();
      assert.equal(fixtures.stores[0].draft.layoutId,"classico");
      await page.reload();
      await layoutPicker.getByRole("radio",{name:"Catálogo clássico",exact:true}).waitFor();
      assert.equal(await layoutPicker.getByRole("radio",{name:"Catálogo clássico",exact:true}).isChecked(),true);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      for (const [slug, category] of [
        ["~classico", "Casa e mesa"], ["~colecoes", "Blusas"],
      ]) {
        await page.goto(base + "/loja/" + slug);
        const store = page.locator(".classico-store, .seg-store");
        await store.locator(".virtual-product, .seg-card").first().waitFor();
        // SSR cards can appear before React hydration. The cart button is only
        // rendered after useStoredBasket restores the browser session.
        await store.getByRole("button", {name: /^(Abrir carrinho,|Sacola,)/}).waitFor();
        // Classic now starts with three curated shelves (four cards each).
        if (slug === "~classico") {
          assert.equal(await store.locator(".atelier-shelf").count(), 3);
          assert.equal(await store.locator(".virtual-product").count(), 12);
          await store.getByRole("button", {name:"Ver todos os produtos"}).click();
          await store.getByRole("heading", {name:"Produtos",exact:true}).waitFor();
          assert.equal(await store.locator(".virtual-product").count(), 20);
          await store.getByRole("button", {name:"Voltar à vitrine"}).click();
          await store.locator(".atelier-shelf").first().waitFor();
        } else {
          assert.equal(await store.locator(".seg-card").count(), 20);
        }
        assert.equal(await store.locator(".virtual-hero img, .seg-banner img").evaluate(async image => {
          await image.decode();
          return image.naturalWidth > 0;
        }), true);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, slug + " com rolagem lateral");
        assert.equal(await page.getByRole("main").count(),1,"a vitrine deve ter um único landmark principal");
        await page.addScriptTag({ content: axe.source });
        recordViolations(width,"vitrine-"+slug,await page.evaluate(async () => (await axe.run()).violations.map(item=>({id:item.id,nodes:item.nodes.map(node=>({target:node.target,summary:node.failureSummary}))}))));
        if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/${slug}-${width}.png`});
        const categoryButton = slug === "~classico"
          ? store.getByRole("navigation", {name:"Compre por departamento"}).getByRole("button", {name:category,exact:true})
          : store.getByRole("navigation", {name:"Categorias"}).getByRole("button", {name:category,exact:true});
        await categoryButton.click();
        if (slug === "~classico") {
          await store.getByRole("heading", {name:category,exact:true}).waitFor();
        } else {
          await store.locator("[data-store-count]").filter({hasText:"5 produtos"}).waitFor();
          assert.equal(await categoryButton.getAttribute("aria-pressed"), "true");
          assert.equal(await store.locator("[data-store-count]").innerText(), "5 produtos", slug);
        }
        assert.equal(await store.locator(".virtual-product, .seg-card").count(), 5);
        if (process.env.UI_SCREENSHOTS && [390, 1440].includes(width)) {
          const folder = process.env.UI_SCREENSHOTS;
          await page.screenshot({path: `${folder}/${slug}-categoria-${width}.png`});
          await store.locator(".virtual-product-name, .seg-card h3 a").first().click();
          await store.locator(".seg-detail h1").waitFor();
          const galleryImage = store.locator(".seg-gallery > .seg-photo img").first();
          assert.equal(await galleryImage.evaluate(async img => { await img.decode(); return getComputedStyle(img).objectFit; }), "contain", slug + " precisa mostrar a foto inteira");
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, slug + " produto com rolagem lateral");

          await page.screenshot({path: `${folder}/${slug}-produto-${width}.png`});
          const zoom=store.getByRole("button",{name:"Ampliar foto do produto",exact:true});
          await zoom.click();
          const title=await store.locator(".seg-detail h1").innerText();
          const zoomDialog=page.getByRole("dialog",{name:title,exact:true});
          await zoomDialog.waitFor();
          const firstSrc=await zoomDialog.locator(".product-zoom-stage img").getAttribute("src");
          assert.equal(firstSrc,await galleryImage.getAttribute("src"));
          if(await zoomDialog.getByRole("button",{name:"Próxima foto",exact:true}).count()){
            await page.keyboard.press("ArrowRight");
            assert.notEqual(await zoomDialog.locator(".product-zoom-stage img").getAttribute("src"),firstSrc);
            await page.keyboard.press("ArrowLeft");
            assert.equal(await zoomDialog.locator(".product-zoom-stage img").getAttribute("src"),firstSrc);
          }
          await page.screenshot({path:`${folder}/${slug}-ampliacao-${width}.png`});
          await page.keyboard.press("Escape");
          await zoomDialog.waitFor({state:"hidden"});
          await page.waitForFunction(()=>document.activeElement?.getAttribute("aria-label")==="Ampliar foto do produto");
          assert.equal(await zoom.evaluate(e=>document.activeElement===e),true);
          await store.locator("[data-store-detail]").getByRole("button", { name: "Adicionar ao carrinho", exact: true }).click();
          const dialog = page.getByRole("dialog", { name: /Minha sacola/ });
          await dialog.waitFor();
          await page.screenshot({path: `${folder}/${slug}-sacola-${width}.png`});
          await dialog.getByRole("button", { name: "Fechar sacola" }).click();
          const picker=store.locator(".mv-picker");
          if(await picker.count()){
            await picker.getByRole("button",{name:"Selecionar várias variações"}).click();
            const inputs=picker.locator("input:not(:disabled)");
            if(await inputs.count()>=2){
              assert.equal(await inputs.nth(0).inputValue(),"");
              await inputs.nth(0).fill("2");await inputs.nth(0).press("Backspace");
              assert.equal(await inputs.nth(0).inputValue(),"");
              await inputs.nth(0).press("1");assert.equal(await inputs.nth(0).inputValue(),"1");
              await inputs.nth(1).fill("2");
              await picker.getByRole("button",{name:"Adicionar selecionados à sacola"}).click();
              await dialog.waitFor();
              assert.ok(await dialog.locator(".vs-bag-items li").count()>=2);
              await dialog.getByRole("button",{name:"Fechar sacola"}).click();
            }
          }
        }

      }
      await page.goto(base+"/loja/~vitrine2");
      const v2=page.locator('[data-storefront="vitrine2"]');
      await v2.locator("a.v2-card").first().waitFor();
      const v2Name=await v2.locator("a.v2-card .v2-name").first().innerText();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+"/vitrine2-"+width+".png",fullPage:true});
      await v2.locator("a.v2-card").first().click();
      await page.getByRole("heading",{name:v2Name,exact:true}).waitFor();
      const v2Photo=page.locator("[data-vitrine2-product] .v2-product-photo img").first();
      assert.ok(await v2Photo.evaluate(async img=>{await img.decode();return img.naturalWidth>0;}));
      const v2Geometry=await require("./f02-v2-overflow-probe.cjs").originalMeasurement(page,width);
      if(v2Geometry.scrollWidth!==width)console.error("F02_ORIGINAL_OVERFLOW",JSON.stringify(v2Geometry));
      assert.equal(v2Geometry.scrollWidth,width);
      await page.addScriptTag({content:axe.source});
      recordViolations(width,"vitrine2-produto",await page.evaluate(async () => (await axe.run()).violations.map(item => ({
        id: item.id, nodes: item.nodes.map(node => ({ target: node.target, summary: node.failureSummary }))
      }))));
      if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+"/vitrine2-produto-"+width+".png",fullPage:true});
      await page.goto(base + "/loja/~classico");
      await page.waitForURL("**/loja/~classico");
      await page.getByRole("link", { name: "Caneca Índigo", exact: true }).click();
      await page.getByRole("heading", { name: "Caneca Índigo" }).waitFor();
      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/produto-publico-${width}.png`, fullPage: true});
      const qty=page.getByRole("spinbutton",{name:"Quantidade",exact:true});
      await qty.fill("2");await qty.press("Backspace");assert.equal(await qty.inputValue(),"");
      await qty.press("1");assert.equal(await qty.inputValue(),"1");
      await qty.fill("");
      const add = page.getByRole("button", { name: "Adicionar ao carrinho" });
      const bag = page.getByRole("dialog", { name: /Minha sacola/ });
      for (let attempt = 0; attempt < 5 && !await bag.isVisible(); attempt++) {
        await add.click();
        await bag.waitFor({ timeout: 500 }).catch(() => {});
      }
      await bag.getByText("Caneca Índigo").waitFor({ timeout: 5000 });
      await bag.getByRole("radio", { name: "Pix", exact: true }).check();
      await bag.getByRole("radio", { name: "Entrega", exact: true }).check();
      const uf = bag.getByRole("combobox", { name: /^UF/ });
      assert.equal(await uf.evaluate(select => getComputedStyle(select).appearance), "base-select");
      await uf.selectOption("GO");
      assert.equal(await uf.inputValue(), "GO");
      const cityBox = await bag.getByLabel("Cidade", { exact: true }).boundingBox();
      const ufBox = await uf.boundingBox();
      assert.ok(Math.abs(cityBox.y - ufBox.y) < 2, "Cidade e UF desalinhadas");
      await bag.getByRole("radio", { name: "Retirada na loja", exact: true }).check();
      await bag.getByRole("button", { name: "Simular pedido" }).click();
      await bag.getByRole("status").filter({ hasText: "Esta é uma loja de demonstração. Nenhum pedido foi enviado." }).waitFor();
      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/sacola-${width}.png`, fullPage: true});
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await page.close();
      console.log(width+"px: overview, axe, new product, active navigation, orders, product list, configuration, categories, import, access, account and checkout passed");
      } catch(error){
        visualFailures.push({width,stage:"journey",error:String(error)});
        console.error("VISUAL_JOURNEY_FAILURE",width,error);
      } finally {for(const context of browser.contexts())await context.close();}
    }
    assert.deepEqual(visualFailures,[],"All visual and accessibility assertions remain mandatory");
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1}).finally(() => server.kill());
