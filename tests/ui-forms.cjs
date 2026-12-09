const { chromium } = require("playwright");
const axe = require("axe-core");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { attachCommercialUiFixture } = require("./commercial-ui-fixture.cjs");
const { checkMarketplaceStandby } = require("./marketplace-ui-fixture.cjs");

const base = "http://127.0.0.1:4187";
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "dev", "--host", "127.0.0.1", "--port", "4187", "--strictPort"], {
  env: { ...process.env, VITE_SUPABASE_URL: "https://vitrina-test.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "test-key" },
  stdio: "ignore",
});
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
    for (const width of (process.env.EVA_VIEWPORTS ? process.env.EVA_VIEWPORTS.split(',').map(Number).filter(w=>[390,768,1440,1920].includes(w)) : [1920, 1440, 1024, 768, 390])) {
      const guest = await browser.newPage({ viewport: { width, height: width === 1920 ? 1320 : 900 } });
      await guest.route("https://vitrina-test.supabase.co/**", route => route.fulfill({json: {}}));
      for (const [mode, heading, output] of [
        ["entrar", "Acesse seu painel", "login"],
        ["cadastro", "Crie sua conta", "cadastro"],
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
        assert.deepEqual(accessViolations, []);
        if (process.env.UI_SCREENSHOTS) await guest.screenshot({path: `${process.env.UI_SCREENSHOTS}/${output}-${width}.png`,fullPage:true});
      }
      await guest.close();
      const page = await browser.newPage({ viewport: { width, height: width === 1920 ? 1320 : 900 } });
      const user = { id: "demo-user", aud: "authenticated", email: "demo@example.test", email_confirmed_at:"2026-12-01T12:00:00Z" };
      await page.addInitScript(user => localStorage.setItem("sb-vitrina-test-auth-token", JSON.stringify({
        access_token: "test-token", token_type: "bearer", refresh_token: "test", expires_at: Math.floor(Date.now()/1000)+3600, user
      })), user);
      const fixtures = {
        stores: [{ id: "demo-shop", slug: "demo-shop", draft: {name: "Ateliê Exemplo", segment: "Moda e acessórios", banner: "/store-demos/moda-banner.webp"}, onboarding_step: 7 }],
        subscriptions: [{store_id:"demo-shop",status:"active",paid_until:"2099-01-01"}],
        products: [{id:"p",name:"Vaso",photos:["/store-demos/moda-4-1.webp"],price_cents:5000,visible:true,variants:[]}],
        orders: [], categories: [], customers: [], merchant_purchases:[], merchant_suppliers:[], merchant_campaigns:[], merchant_coupons:[],
        catalog_finance_summary: {revenue_cents:6000,sale_count:1,paid_expenses_cents:1000,open_cents:2500,overdue_cents:0},
        catalog_expenses: [{id:"expense-fixture",description:"Embalagens",amount_cents:2500,due_date:"2099-01-01",paid_date:null}],
        sales_margin: [{ channel: "whatsapp", order_count: 1, total_cents: 6000, gross_margin_cents: 3000, missing_cost_count: 0 }],
      };
      const bulkCalls=[];
      await page.route("https://vitrina-test.supabase.co/**", route => {
        const key = new URL(route.request().url()).pathname.split("/").at(-1);
        if(key==="merchant_bulk_edit_products"){
          const payload=route.request().postDataJSON();bulkCalls.push(payload);
          assert.equal(payload.p_store,fixtures.stores[0].id);
          const items=fixtures.products.filter(p=>payload.p_products.includes(p.id));
          assert.equal(items.length,payload.p_products.length);
          if(payload.p_action==="shipping")assert.equal(fixtures.stores[0].sales_mode,"storefront");
          if(payload.p_apply){assert.equal(payload.p_preview_token,"a".repeat(32));assert.equal(payload.p_operation,bulkCalls.at(-2).p_operation);if(payload.p_action==="discount_percent")for(const p of items)p.sale_price_cents=Math.round(p.price_cents*(100-payload.p_values.value)/100);}
          return route.fulfill({json:{selectedProducts:items.length,affectedProducts:items.length,affectedVariants:0,examples:items.slice(0,2).map(p=>({name:p.name,before:p.price_cents,after:Math.round(p.price_cents*.8)})),token:"a".repeat(32),applied:payload.p_apply,reused:false}});
        }
        if(key==="control_account_allowed")return route.fulfill({json:true});
        if(key==="merchant_plan_limits")return route.fulfill({json:{maxProducts:150,maxPhotos:5,productCount:fixtures.products.length}});
        if (key === "stores" && route.request().method() === "POST") {
          const payload = route.request().postDataJSON();
          fixtures.stores = [{ ...payload, id: "new-shop", onboarding_step: 1, suspended_at: null, sales_mode: "catalog" }];
          return route.fulfill({ status: 201, json: {id:fixtures.stores[0].id} });
        }
        if (key === "merchant_paid_access") {
          const paid = fixtures.subscriptions.some(item => item.store_id === route.request().postDataJSON().shop && item.status === "active" && item.paid_until >= "2026-12-02");
          return route.fulfill({ json: paid });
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
          if(!fixtures.subscriptions.some(item=>item.store_id===p_store&&item.status==="active"))return route.fulfill({status:403,json:{code:"42501",message:"permission denied"}});
          Object.assign(store,{published:structuredClone(store.draft),onboarding_step:7});
          return route.fulfill({json:true});
        }
        if (key === "stores" && route.request().method() === "PATCH") {
          Object.assign(fixtures.stores[0], route.request().postDataJSON());
          return route.fulfill({ status: 204 });
        }
        return route.fulfill({json: fixtures[key] ?? false});
      });
      const pixFixture = {
        id: "pay_checkout_ui", amountCents: 2990, dueOn: "2099-01-01", expirationDate: "2099-01-01 23:59:59",
        encodedImage: "iVBORw0KGgoAAAANSUhEUgAAALkAAAC5AQAAAABc1qPxAAABaUlEQVR4nO2WPY6DMBSEH6JwyRF8k3AxJCNxMXITH8ElBcrbGXtXJJu0TKQoLojgS/Hk+bHNX6/ZvuCDQTGzrkx4DruFFb9BCJL7FXQbS+/hipGUYDK8zpilTDHgL1ENONA6LNnfAXwnTXpAPQDsQh/8F+ps0JxIKfB4tuipoC5Qv5nFp3CeDKDHxvjZZVi4OUsOShA3SBFRALNtHRwhBFyUwkaYEPMhCzrA4rkMnlkAtMUxrgBQgNUQv5V63IY9ug5gDBt9rq1n/hBOAfhVAQWQcvWkFrB4agHAiX5nBgFADDp36rEzEMmDDuAbs8++x7d7lwgAS58m5C0jIgamBNwNZqF+Qxrno/QFAAngVJu1NUUlqCdO8nbke+mzEPydtSxfay0gBIml3zuysGM3Snq4fpwN2s0yIgG0ox1TqQBUQAX1Xs+8IAeOC33yjVcNJaAe2BKCjA1J2YWgOpEWaDGQgpfrCz4X/ACYRJeaqRDpFgAAAABJRU5ErkJggg==",
        payload: "000201-checkout-ui-fixture",
      };
      const commercial=await attachCommercialUiFixture(page,fixtures,pixFixture);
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
        if(params.get("canonical")==="1")return route.fulfill({json:{finance:commercial.finance()}});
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
      await page.getByRole("heading", { name: "Sua loja online, pronta para vender." }).waitFor();
      assert.equal(await page.title(), "Katálu");
      assert.equal(await page.locator('link[rel="icon"][sizes="32x32"]').getAttribute("href"), "/brand/favicon-32.png");
      const publicLogo = page.locator("header .katalu-brand img");
      assert.equal(await publicLogo.getAttribute("src"), "/brand/katalu-horizontal.webp");
      assert.equal(await publicLogo.evaluate(async image => { await image.decode();return image.naturalWidth; }), 640);

      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, "Landing com rolagem lateral");
      if (process.env.UI_SCREENSHOTS) await page.screenshot({ path: `${process.env.UI_SCREENSHOTS}/landing-${width}.png`, fullPage: true });
      if ([390, 1440].includes(width)) {
        const studio = page.getByRole("button", { name: "Gerencie o catálogo", exact: true });
        await studio.click();
        assert.equal(await studio.getAttribute("aria-expanded"), "true");
        await page.getByRole("img", { name: "Tela de produtos do painel da Katálu" }).waitFor();
        for (const [label, heading, slug] of [["Moda","Trama Solar","colecoes"],["Catálogo clássico","Catálogo clássico","classico"]]) {
          const gallery = page.getByRole("button", { name: label, exact: true });
          await page.locator(".kl-collage").evaluate(async node=>{
            await Promise.all([...node.querySelectorAll("img")].map(img=>img.decode()));
          });
          const collageSafe=await page.locator(".kl-collage").evaluate(node=>({
            overflow:getComputedStyle(node).overflow,
            images:[...node.querySelectorAll("img")].map(img=>({height:img.offsetHeight,limit:node.clientHeight,pointerEvents:getComputedStyle(img).pointerEvents}))
          }));
          assert.equal(collageSafe.overflow,"hidden","colagem não pode invadir o bloco de demonstrações");
          assert.ok(collageSafe.images.every(img=>img.height<=img.limit&&img.pointerEvents==="none"),"imagens decorativas precisam caber e não bloquear ações");
          await gallery.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
          await gallery.click();
          assert.equal(await gallery.getAttribute("aria-pressed"),"true");
          await page.getByRole("heading", { name: heading, exact: true }).waitFor();
          assert.equal(await page.getByRole("link", { name: "Abrir loja de "+label.toLowerCase(), exact: true }).getAttribute("href"), "/loja/~"+slug);
        }
        // The old comparison drawer was replaced by server-published plan cards.
        const plans=page.getByRole("region",{name:"Planos da Katáluu",exact:true});
        const catalog=plans.locator("article").filter({has:page.getByRole("heading",{name:"Catálogo",exact:true})});
        const storefront=plans.locator("article").filter({has:page.getByRole("heading",{name:"Loja virtual",exact:true})});
        await catalog.getByText("150 produtos",{exact:true}).waitFor();
        await catalog.getByText("5 fotos por produto",{exact:true}).waitFor();
        assert.match(await catalog.innerText(),/29,90/);
        assert.match(await catalog.getByRole("link",{name:"Escolher Catálogo"}).getAttribute("href"),/plano=catalog$/);
        await storefront.getByText("Indisponível",{exact:true}).waitFor();
        assert.equal(await storefront.getByRole("link",{name:/Escolher/}).count(),0);
        assert.equal(await plans.getByText("plan.catalog.base",{exact:true}).count(),0);
        const moreQuestions=page.getByRole("button",{name:"Ver mais perguntas",exact:true});
        await moreQuestions.click();
        assert.equal(await page.getByRole("button",{name:"Mostrar menos",exact:true}).getAttribute("aria-expanded"),"true");
        await page.getByText("Quais layouts estão disponíveis?",{exact:true}).click();
        await page.getByText("Moda e Catálogo clássico. Você escolhe e personaliza depois de contratar.",{exact:true}).waitFor();
        await page.getByRole("button",{name:"Mostrar menos",exact:true}).click();
        assert.equal(await moreQuestions.getAttribute("aria-expanded"),"false");
        const segments = page.getByRole("region", { name: "Para lojas de todos os segmentos." });
        assert.equal(await segments.getByRole("listitem").count(), 16);
        assert.equal(await segments.getByRole("listitem").filter({ hasText: "Vinhos" }).count(), 1);
        assert.equal(await segments.getByRole("listitem").filter({ hasText: "Móveis planejados" }).count(), 1);
        await page.getByRole("button", { name: "Pausar animações" }).click();
        assert.equal(await segments.locator(".kl-segment-track").evaluate(e => getComputedStyle(e).animationPlayState), "paused");
        assert.equal(await page.locator(".kl-desktop").evaluate(e => getComputedStyle(e).animationPlayState), "paused");
        await page.addScriptTag({ content: axe.source });
        assert.deepEqual(await page.evaluate(async () => (await axe.run()).violations.map(item => ({
          id: item.id, targets: item.nodes.map(node => node.target)
        }))), []);
      }

      await page.goto(base + "/painel");
      await page.getByRole("heading",{name:"Visão geral"}).waitFor();
      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/painel-${width}.png`, fullPage: true});
      await page.addScriptTag({content:axe.source});
      const violations = await page.evaluate(async () => (await axe.run()).violations.map(item => ({
        id: item.id, targets: item.nodes.map(node => ({ target: node.target, summary: node.failureSummary }))
      })));
      assert.deepEqual(violations, []);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      // Um lojista com catálogo existente não vê ação para criar outra loja.
      assert.equal(await page.getByRole("link", { name: "Configurar meu catálogo" }).count(), 0);
      assert.equal(await page.getByRole("combobox", { name: "Trocar loja" }).count(), 0);
      // Current commercial order: no configuration/publishing before confirmed rights.
      const existingStores=fixtures.stores,existingSubscriptions=fixtures.subscriptions;
      const oldStep=existingStores[0].onboarding_step;
      fixtures.stores=[];fixtures.subscriptions=[];
      await page.goto(base+"/painel");
      await page.getByRole("heading",{name:"Escolha como quer vender.",exact:true}).waitFor();
      assert.equal(await page.getByRole("button",{name:"Novo produto",exact:true}).count(),0);
      await page.goto(base+"/onboarding");
      await page.getByRole("heading",{name:"Comece pelo seu catálogo",exact:true}).waitFor();
      const brand=page.getByRole("textbox",{name:"Nome da sua marca"});
      await brand.fill("Ateliê Aurora");
      await page.getByText("https://atelie-aurora.kataluu.com.br/",{exact:true}).waitFor();
      await page.getByRole("button",{name:"Escolher layout",exact:true}).click();
      await page.getByRole("heading",{name:"Finalize sua assinatura",exact:true}).waitFor();
      assert.equal(fixtures.stores.length,1);
      assert.equal(fixtures.stores[0].slug,"atelie-aurora");
      await page.goto(base+"/onboarding");
      await page.getByRole("heading",{name:"Finalize sua assinatura",exact:true}).waitFor();
      assert.equal(fixtures.stores.length,1,"uma conta não cria outra loja");
      fixtures.stores=existingStores;
      fixtures.stores[0].onboarding_step=6;
      await page.goto(base+"/painel?secao=produtos");
      await page.getByRole("heading",{name:"Finalize sua assinatura",exact:true}).waitFor();
      assert.equal(await page.getByRole("link",{name:"Ver assinatura",exact:true}).getAttribute("href"),"/checkout");
      assert.equal(await page.getByRole("button",{name:"Publicar minha vitrine",exact:true}).count(),0);
      assert.equal(await page.getByRole("button",{name:/Conectar/}).count(),0);
      assert.equal(await page.getByRole("link",{name:"Novo produto",exact:true}).count(),0);
      if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+"/onboarding-conclusao-"+width+".png",fullPage:true});
      fixtures.subscriptions=existingSubscriptions;
      await page.reload();
      await page.getByRole("heading",{name:"Produtos",exact:true}).waitFor();
      await page.getByRole("button",{name:"Publicar minha vitrine",exact:true}).and(page.locator(":enabled")).waitFor();
      fixtures.stores[0].onboarding_step=oldStep;
      await page.goto(base+"/painel");
      await page.getByRole("heading",{name:"Visão geral",exact:true}).waitFor();
      // Scripts injetados via addScriptTag não sobrevivem à navegação.
      await page.addScriptTag({ content: axe.source });
      await page.getByRole("link",{name:"Novo produto"}).click();
      await page.getByRole("heading",{name:"Novo produto"}).waitFor();
      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/editor-produto-${width}.png`, fullPage: true});
      const name = page.getByRole("textbox", { name: "Nome", exact: true });
      assert.ok((await name.boundingBox()).width >= Math.min(420, Math.max(240, width - 370)), "O campo Nome deve ocupar a coluna");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.deepEqual(await page.evaluate(async () => (await axe.run()).violations.map(item => item.id)), []);
      await name.fill("Produto de teste");
      await page.getByRole("complementary", { name: "Prévia da capa" }).getByText("Produto de teste", { exact: true }).waitFor();
      const editor = page.getByRole("navigation", { name: "Seções do editor" });
      await editor.getByRole("button", { name: "Fotos", exact: true }).click();
      await page.getByLabel("Enviar fotos", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Salvar produto", exact: true }).click();
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("name")), "price");
      await editor.getByRole("button", { name: "Informações", exact: true }).click();
      assert.equal(await name.inputValue(), "Produto de teste");
      await page.getByRole("checkbox", { name: /escolher tamanho/ }).check();
      await editor.getByRole("button", { name: "Variações", exact: true }).click();
      await page.getByRole("button", { name: "Adicionar Tamanho" }).click();
      const sizes = page.getByRole("dialog", { name: "Escolher tamanhos" });
      for (const size of ["P", "M"]) await sizes.getByRole("button", { name: size, exact: true }).click();
      await sizes.getByRole("button", { name: "Confirmar" }).click();
      await page.getByRole("button", { name: "Adicionar Cor" }).click();
      const colors = page.getByRole("dialog", { name: "Escolher cores" });
      for (const color of ["Preto", "Branco"]) await colors.getByRole("button", { name: color, exact: true }).click();
      await colors.getByRole("button", { name: "Confirmar" }).click();
      await page.getByRole("button", { name: "Gerar combinações" }).click();
      await page.getByRole("heading", { name: /Combinações \(4\)/ }).waitFor();
      const variantStocks = page.getByRole("spinbutton", { name: /^Estoque de / });
      assert.deepEqual(await variantStocks.all().then(fields => Promise.all(fields.map(field => field.inputValue()))), ["", "", "", ""]);
      await page.getByRole("spinbutton", { name: "Estoque por variação" }).fill("12");
      await page.getByRole("button", { name: "Aplicar estoque a todas" }).click();
      assert.deepEqual(await variantStocks.all().then(fields => Promise.all(fields.map(field => field.inputValue()))), ["12", "12", "12", "12"]);
      await variantStocks.first().fill("0");
      assert.equal(await variantStocks.first().inputValue(), "0");
      await editor.getByRole("button", { name: "Preços", exact: true }).click();
      await page.locator('input[name="price"]').fill("24.90");
      await page.getByRole("button", { name: "Próximo", exact: true }).click();
      await page.reload();
      await page.getByRole("heading", { name: "Novo produto" }).waitFor();
      assert.deepEqual(await variantStocks.all().then(fields => Promise.all(fields.map(field => field.inputValue()))), ["0", "12", "12", "12"]);
      await editor.getByRole("button", { name: "Preços", exact: true }).click();
      assert.equal(await page.locator('input[name="price"]').inputValue(), "24.90");

      if (width === 390) await page.getByRole("button",{name:"Menu",exact:true}).click();
      const active = page.getByRole("navigation", { name: "Operação da loja" }).locator('[aria-current="page"]');
      assert.equal(await active.count(),1);
      assert.equal((await active.innerText()).trim(),"Produtos");
      const orderGroup=page.getByRole("navigation",{name:"Operação da loja"}).getByRole("button",{name:"Pedidos",exact:true});
      if(await orderGroup.getAttribute("aria-expanded")==="false")await orderGroup.click();
      await page.getByRole("navigation",{name:"Operação da loja"}).getByRole("link",{name:"Pedidos",exact:true}).click();
      await page.getByText("Nenhum pedido recebido.").waitFor();
      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/pedidos-${width}.png`, fullPage: true});
      if (width === 390) await page.getByRole("button",{name:"Menu",exact:true}).click();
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
        assert.ok(filterBoxes.every((box, index) => !index || box.y >= filterBoxes[index - 1].y + filterBoxes[index - 1].height));
      }

      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/produtos-${width}.png`, fullPage: true});
      // Bulk editor: all results across pages, then one-product selection and storefront-only freight.
      const originalProducts=fixtures.products;
      fixtures.products=Array.from({length:10},(_,i)=>({id:"bulk-"+i,name:"Produto "+String(i+1).padStart(2,"0"),photos:[],price_cents:10000,visible:true,variants:[{id:"variant-"+i,label:"Padrão",stock:i%2===0?0:5,price_cents:null}]}));
      await page.goto(base+"/painel?secao=produtos");
      await page.getByRole("button",{name:"Selecionar todos os 10 resultados",exact:true}).click();
      await page.getByRole("button",{name:"Editar em massa",exact:true}).click();
      let bulk=page.getByRole("dialog",{name:"Editar em massa"});
      assert.equal(await bulk.locator('option[value="shipping"]').count(),0);
      await bulk.getByLabel("Percentual (%)").fill("20");
      await bulk.getByRole("button",{name:"Conferir alterações"}).click();
      await bulk.getByRole("heading",{name:"Confira antes de aplicar"}).waitFor();
      assert.equal(fixtures.products.filter(p=>p.sale_price_cents!=null).length,0);
      assert.equal(bulkCalls.at(-1).p_products.length,10);
      assert.equal(bulkCalls.at(-1).p_values.value,20);
      await bulk.getByRole("button",{name:"Aplicar alterações"}).click();
      await bulk.waitFor({state:"hidden"});
      assert.equal(fixtures.products.filter(p=>p.sale_price_cents===8000).length,10);
      await page.locator("[data-product-filters]").getByRole("combobox",{name:/Estoque/}).selectOption("empty");
      await page.getByRole("button",{name:"Selecionar todos os 5 resultados",exact:true}).waitFor();
      await page.getByRole("checkbox",{name:"Selecionar Produto 01",exact:true}).check();
      await page.getByRole("button",{name:"Editar em massa",exact:true}).click();
      bulk=page.getByRole("dialog",{name:"Editar em massa"});
      await bulk.getByLabel("O que deseja editar?").selectOption("stock_empty");
      await bulk.getByLabel("Quantidade por variação").fill("10");
      await bulk.getByRole("button",{name:"Conferir alterações"}).click();
      await bulk.getByRole("heading",{name:"Confira antes de aplicar"}).waitFor();
      assert.deepEqual(bulkCalls.at(-1).p_products,["bulk-0"]);
      await bulk.getByRole("button",{name:"Voltar",exact:true}).click();
      await bulk.getByRole("button",{name:"Cancelar",exact:true}).click();
      fixtures.stores[0].sales_mode="storefront";
      await page.goto(base+"/painel?secao=produtos");
      await page.getByRole("button",{name:"Selecionar todos os 10 resultados",exact:true}).click();
      await page.getByRole("button",{name:"Editar em massa",exact:true}).click();
      bulk=page.getByRole("dialog",{name:"Editar em massa"});
      await bulk.getByLabel("O que deseja editar?").selectOption("shipping");
      for(const [label,value] of [["Largura (cm)","20"],["Altura (cm)","10"],["Comprimento (cm)","30"],["Peso (kg)","0.35"]])await bulk.getByLabel(label,{exact:true}).fill(value);
      await bulk.getByRole("button",{name:"Conferir alterações"}).click();
      await bulk.getByRole("heading",{name:"Confira antes de aplicar"}).waitFor();
      assert.deepEqual(bulkCalls.at(-1).p_values,{missingOnly:false,width_cm:20,height_cm:10,length_cm:30,weight_kg:0.35});
      await bulk.getByRole("button",{name:"Aplicar alterações"}).click();
      await bulk.waitFor({state:"hidden"});
      fixtures.products=originalProducts;
      fixtures.stores[0].sales_mode="catalog";
      // Domain: a bare registered address is explicitly normalized, inactive access preparation
      // never reserves a hostname, paid setup proceeds to DNS and verified HTTPS.
      await page.goto(base+"/painel?secao=dominio");
      const domainPage=page.locator(".integration-workspace");
      await domainPage.getByRole("button",{name:"Ver instruções DNS",exact:true}).waitFor();
      await domainPage.getByRole("button",{name:"Ver instruções DNS",exact:true}).click();
      await domainPage.getByRole("alert").waitFor();
      await domainPage.getByRole("textbox",{name:/Domínio/}).fill("exemplo-loja.com.br");
      await domainPage.getByText("www.exemplo-loja.com.br",{exact:true}).waitFor();
      await domainPage.getByRole("button",{name:"Ver instruções DNS",exact:true}).click();
      await domainPage.getByRole("heading",{name:"2. Registros DNS para preparar"}).waitFor();
      assert.equal(domainCalls.length,0,"inactive access preview must not reserve");
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      domainAllowed=true;
      await domainPage.getByRole("button",{name:"Atualizar situação do plano"}).click();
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
      await setup.getByLabel("Nome da loja",{exact:true}).fill("Loja configurada");
      await setup.getByLabel(/WhatsApp \(obrigatório\)/).fill("(62) 99999-9999");
      await setup.getByRole("button",{name:"Salvar e continuar"}).click();
      await setup.getByRole("heading",{name:"Pagamento",exact:true}).waitFor();
      assert.equal(fixtures.stores[0].draft.whatsapp,"5562999999999");
      assert.equal(fixtures.stores[0].draft.name,"Loja configurada");
      assert.equal(await setup.getByRole("heading",{name:"Contas conectadas"}).count(),0);
      await setup.getByRole("button",{name:"Salvar e continuar"}).click();
      await setup.getByRole("heading",{name:"Entrega e retirada",exact:true}).first().waitFor();
      await setup.getByRole("button",{name:"Salvar e continuar"}).click();
      await setup.getByRole("heading",{name:"Revisão",exact:true}).waitFor();
      assert.equal(await setup.getByText("Combinado pelo WhatsApp",{exact:true}).count(),1);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      fixtures.stores[0].sales_mode="storefront";
      await page.goto(base + "/painel?secao=configurar-loja");
      await setup.getByRole("heading",{name:"Configurar loja",exact:true}).waitFor();
      await setup.getByRole("button",{name:"Salvar e continuar"}).click();
      await setup.getByRole("heading",{name:"Mercado Pago",exact:true}).waitFor();
      assert.equal(await setup.getByRole("heading",{name:"Melhor Envio",exact:true}).count(),0);
      await setup.getByRole("button",{name:"Salvar e continuar"}).click();
      await setup.getByRole("heading",{name:"Melhor Envio",exact:true}).waitFor();
      await setup.getByLabel("CEP de origem",{exact:true}).fill("74000000");
      await setup.getByRole("button",{name:"Salvar e continuar"}).click();
      await setup.getByRole("heading",{name:"Revisão",exact:true}).waitFor();
      assert.equal(fixtures.stores[0].draft.settings.originPostalCode,"74000000");
      fixtures.stores[0].sales_mode="catalog";
      await page.goto(base + "/painel?secao=faturamento");
      await page.getByRole("heading",{name:"Financeiro do catálogo",exact:true}).waitFor();
      await page.getByRole("rowheader",{name:"Embalagens",exact:true}).waitFor();
      await page.getByText("Faturamento total no período",{exact:true}).waitFor();
      assert.match(await page.locator(".finance-metrics").innerText(),/60,00/);
      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/faturamento-${width}.png`, fullPage: true});
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      fixtures.stores[0].sales_mode = "storefront";
      await page.goto(base+"/painel?secao=faturamento");
      await page.getByRole("heading",{name:"Vendas confirmadas",exact:true}).waitFor();
      await page.getByRole("rowheader",{name:"WhatsApp"}).waitFor();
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
      if(width===390)await page.getByRole("button",{name:"Menu",exact:true}).click();
      const nav=page.getByRole("navigation",{name:"Operação da loja"});
      assert.equal(await nav.getByRole("button",{name:"Integrações",exact:true}).count(),0);
      assert.equal(await nav.locator('a[href*="secao=ia"]').count(),0);
      assert.equal(await nav.locator('a[href*="secao=marketplaces"]').count(),0);
      assert.equal(await nav.locator('a[href*="secao=dominio"]').count(),1);
      const shopGroup=nav.getByRole("button",{name:"Loja virtual",exact:true});
      if(await shopGroup.getAttribute("aria-expanded")==="false")await shopGroup.click();
      await nav.getByRole("link",{name:"Conectar pagamento e frete",exact:true}).click();
      await page.waitForURL(url=>url.searchParams.get("secao")==="loja-integracoes");
      const connections=page.getByRole("region",{name:"Integrações",exact:true});
      await connections.waitFor();
      await connections.getByText("Status atualizado",{exact:true}).waitFor();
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
      await mp.getByText("Conta conectada",{exact:true}).waitFor();
      await mp.getByRole("button",{name:"Testar conexão",exact:true}).click();
      await mp.getByText("Acesso verificado · Ambiente de teste",{exact:true}).waitFor();
      assert.equal(await connections.getByText("Não conectada",{exact:true}).count(),1);
      await page.unroute("**/api/integrations/start");
      fixtures.commerce_connection_status=[];
      await page.reload();
      await connections.getByText("Status atualizado",{exact:true}).waitFor();
      assert.equal(await connections.getByRole("button",{name:"Conectar",exact:true}).count(),2);
      await checkMarketplaceStandby(page,base,width);
      await page.goto(base+"/painel?secao=marketing");
      await page.getByRole("heading",{name:"Campanhas e cupons",exact:true}).waitFor();
      await page.getByRole("button",{name:"Novo cupom",exact:true}).click();
      await page.getByLabel("Código",{exact:true}).waitFor();
      await page.goto(base+"/painel?secao=compras");
      await page.getByRole("heading",{name:"Compras e fornecedores",exact:true}).last().waitFor();
      await page.getByRole("button",{name:"Fornecedores",exact:true}).click();
      await page.getByRole("button",{name:"Novo fornecedor",exact:true}).click();
      await page.getByLabel("Nome",{exact:true}).waitFor();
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
      assert.deepEqual(await layout.getByRole("radio").all().then(radios => Promise.all(radios.map(radio => radio.evaluate(input => input.labels[0].textContent.trim())))), ["Moda", "Catálogo clássico"]);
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
      assert.deepEqual(await page.evaluate(async () => (await axe.run()).violations.map(item => ({ id: item.id, nodes: item.nodes.map(node => node.target) }))), []);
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
        assert.ok((await field.boundingBox()).width >= 200, path + " tem campo estreito");
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, path + " tem rolagem lateral");
        if (process.env.UI_SCREENSHOTS && ["/acesso?modo=recuperar","/conta","/checkout"].includes(path)) {
          await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/${path.includes("acesso") ? "acesso" : path.slice(1)}-${width}.png`, fullPage: true});
        }
      }
      // Current subscription contract; all operations are mock HTTP responses.
      await page.goto(base+"/checkout");
      await page.getByRole("heading",{name:"Meu plano",exact:true}).waitFor();
      await page.getByText("Assinatura ativa",{exact:true}).waitFor();
      await page.getByRole("heading",{name:"Seu plano atual",exact:true}).waitFor();
      await page.getByRole("heading",{name:"Limites e utilização",exact:true}).waitFor();
      assert.equal(await page.getByRole("progressbar",{name:"Utilização de produtos"}).getAttribute("value"),"31");
      await page.getByRole("heading",{name:"Financeiro da assinatura",exact:true}).waitFor();
      await page.getByText("Nenhuma cobrança verificada.",{exact:true}).waitFor();
      assert.equal(await page.getByText("Gerar ou recuperar cobrança",{exact:true}).count(),0);
      assert.equal(await page.getByRole("button",{name:"Gerar código Pix",exact:true}).count(),0,"sem operação não pode gerar cobrança");
      assert.equal(await page.getByRole("link",{name:"Ir para o painel",exact:true}).getAttribute("href"),"/painel");
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+"/meu-plano-ativo-"+width+".png",fullPage:true});
      // The reported legacy price is a courtesy, not a recurring commercial offer.
      commercial.setCourtesy(true);
      await page.reload();
      await page.getByText("Em cortesia",{exact:true}).waitFor();
      await page.getByText("46 de 100",{exact:true}).waitFor();
      await page.getByText("54 vagas disponíveis",{exact:true}).waitFor();
      await page.getByRole("heading",{name:"Preços dos planos atuais",exact:true}).waitFor();
      assert.equal(await page.getByRole("progressbar",{name:"Utilização de produtos"}).getAttribute("value"),"46");
      assert.doesNotMatch(await page.locator(".commercial-account").innerText(),/R\$\s*5,00|Plano antigo de teste|plan\.catalog\.private_teste_pagamento/);
      assert.equal(await page.getByRole("button",{name:"Gerar código Pix",exact:true}).count(),0);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+"/meu-plano-cortesia-"+width+".png",fullPage:true});
      commercial.setCourtesy(false);
      fixtures.stores[0].onboarding_step=6;fixtures.subscriptions=[];
      await page.reload();
      await page.getByRole("heading",{name:"Escolha como quer vender.",exact:true}).waitFor();
      const plan=page.getByRole("radio",{name:"Catálogo",exact:true});
      const unavailable=page.getByRole("radio",{name:"Loja virtual",exact:true});
      await plan.waitFor();assert.equal(await unavailable.isDisabled(),true);
      assert.equal(await page.getByRole("radio",{name:"Plano antigo de teste",exact:true}).count(),0);
      assert.equal(await page.getByRole("button",{name:"Continuar",exact:true}).isDisabled(),true);
      assert.equal(await page.getByLabel("CPF ou CNPJ",{exact:true}).count(),0);
      await plan.check();
      await page.getByRole("button",{name:"Continuar",exact:true}).click();
      await page.getByRole("heading",{name:"Confira seu pedido.",exact:true}).waitFor();
      const returnToPlans=page.getByRole("button",{name:"Alterar plano",exact:true});
      await returnToPlans.waitFor();
      assert.equal(await returnToPlans.evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(255, 255, 255)");
      await returnToPlans.hover();
      await page.addScriptTag({content:axe.source});
      assert.deepEqual(await page.evaluate(async()=> (await axe.run(".first-checkout-review",{runOnly:["color-contrast"]})).violations.map(item=>item.id)),[]);
      if(process.env.UI_SCREENSHOTS)await page.locator(".first-checkout-review").screenshot({path:process.env.UI_SCREENSHOTS+"/contraste-checkout-"+width+".png"});
      await returnToPlans.click();
      await page.getByRole("heading",{name:"Escolha como quer vender.",exact:true}).waitFor();
      await plan.check();await page.getByRole("button",{name:"Continuar",exact:true}).click();
      await page.getByRole("button",{name:"Continuar para pagamento",exact:true}).click();
      await page.getByRole("heading",{name:"Finalize sua contratação.",exact:true}).waitFor();
      await page.getByText(/Pedido recebido. Sua assinatura ainda não está ativa./).waitFor();
      assert.equal(commercial.pending(),true);
      await page.getByLabel("Nome completo ou razão social",{exact:true}).fill("Pessoa de teste");
      await page.getByLabel("CPF ou CNPJ",{exact:true}).fill("52998224725");
      await page.getByRole("button",{name:"Gerar código Pix",exact:true}).click();
      const pixPanel=page.getByRole("region",{name:"Pague com Pix",exact:true});
      await pixPanel.getByRole("img",{name:"QR Code Pix desta mensalidade"}).waitFor();
      assert.equal(await pixPanel.getByLabel("Pix Copia e Cola").inputValue(),pixFixture.payload);
      assert.equal(commercial.pending(),true,"QR não é prova de pagamento");
      await page.context().grantPermissions(["clipboard-read","clipboard-write"],{origin:base});
      await pixPanel.getByRole("button",{name:"Copiar código Pix"}).click();
      await pixPanel.getByRole("button",{name:"Código copiado"}).waitFor();
      assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),pixFixture.payload);
      assert.equal(new URL(page.url()).pathname,"/checkout");
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      await page.addScriptTag({content:axe.source});
      await pixPanel.evaluate(async el=>{await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
      assert.deepEqual(await page.evaluate(async()=> (await axe.run(".pix-checkout")).violations.map(item=>item.id)),[]);
      if(process.env.UI_SCREENSHOTS)await pixPanel.screenshot({path:process.env.UI_SCREENSHOTS+"/pix-"+width+".png"});
      await pixPanel.getByRole("button",{name:"Fechar pagamento Pix"}).click();
      await page.getByRole("button",{name:"Consultar pagamento",exact:true}).click();
      await pixPanel.waitFor();
      assert.equal(commercial.pending(),true);
      // Only the injected confirmed provider observation flips fixture rights.
      commercial.confirmProvider();
      await page.getByRole("button",{name:"Consultar pagamento",exact:true}).click();
      await page.getByText("Assinatura ativa",{exact:true}).waitFor();
      await page.getByRole("heading",{name:"Últimas cobranças",exact:true}).waitFor();
      await page.locator(".commercial-invoice").getByText(/Recebido/).waitFor();
      await page.getByRole("link",{name:"Ir para o painel",exact:true}).click();
      await page.getByRole("heading",{name:"Visão geral",exact:true}).waitFor();
      await page.goto(base+"/painel?secao=produtos");
      await page.getByRole("button",{name:"Publicar minha vitrine",exact:true}).and(page.locator(":enabled")).waitFor();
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
      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/minha-vitrine-${width}.png`, fullPage:true});
      await device.getByRole("button", { name: "Desktop" }).click();
      assert.equal(await page.locator(".store-preview-stage").getAttribute("data-device"), "desktop");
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
        assert.deepEqual(await page.evaluate(async () => (await axe.run()).violations.map(item => item.id)), []);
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
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1}).finally(() => server.kill());
