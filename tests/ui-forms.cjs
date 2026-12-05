const { chromium } = require("playwright");
const axe = require("axe-core");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");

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
          return { canvas: style.backgroundColor, font: style.fontFamily };
        });
        assert.equal(accessTokens.canvas, "rgb(243, 245, 249)", "fundo de acesso divergente da referência");
        assert.match(accessTokens.font, /DM Sans/, "acesso deve usar a tipografia unificada");
        if (width >= 768) {
          assert.equal(await guest.locator(".access-nav .access-mobile-brand").isVisible(), false,
            "marca exclusiva do celular não deve aparecer ao lado do link desktop");
          const headingPosition = await guest.getByRole("heading", { name: heading }).boundingBox();
          assert.ok(headingPosition.y < 300, "formulário de acesso deve começar no topo como a referência");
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
      const user = { id: "demo-user", aud: "authenticated", email: "demo@example.test" };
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
      await page.route("https://vitrina-test.supabase.co/**", route => {
        const key = new URL(route.request().url()).pathname.split("/").at(-1);
        if(key==="control_account_allowed")return route.fulfill({json:true});
        if(key==="merchant_plan_limits")return route.fulfill({json:{maxProducts:150,maxPhotos:5,productCount:fixtures.products.length}});
        if (key === "stores" && route.request().method() === "POST") {
          const payload = route.request().postDataJSON();
          fixtures.stores = [{ ...payload, id: "new-shop", onboarding_step: 1, suspended_at: null, sales_mode: "catalog" }];
          return route.fulfill({ status: 201, json: fixtures.stores[0] });
        }
        if (key === "merchant_paid_access") {
          const paid = fixtures.subscriptions.some(item => item.status === "active" && item.paid_until >= "2026-12-02");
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
      let paymentConfirmed = false;
      await page.route("**/api/billing/start", route => {
        assert.equal(route.request().method(), "POST");
        assert.equal(route.request().postDataJSON().slug, "demo-shop");
        fixtures.subscriptions = [{store_id:"demo-shop",status:"pending",monthly_cents:500,hasProvider:true}];
        return route.fulfill({json:{pix:pixFixture}});
      });
      await page.route("**/api/billing/account**", route => {
        const params = new URL(route.request().url()).searchParams;
        if (params.get("payment")) {
          assert.equal(params.get("payment"), pixFixture.id);
          if (paymentConfirmed) Object.assign(fixtures.subscriptions[0], {status:"active",paid_until:"2099-01-01"});
          return route.fulfill({json:{status:paymentConfirmed ? "paid" : "pending"}});
        }
        if (params.get("invoice") === "1") return route.fulfill({json:{pix:pixFixture}});
        const shop = fixtures.stores[0];
        const subscription = fixtures.subscriptions.find(item => item.store_id === shop?.id);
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
          await gallery.click();
          assert.equal(await gallery.getAttribute("aria-pressed"),"true");
          await page.getByRole("heading", { name: heading, exact: true }).waitFor();
          assert.equal(await page.getByRole("link", { name: "Abrir loja de "+label.toLowerCase(), exact: true }).getAttribute("href"), "/loja/~"+slug);
        }
        await page.getByRole("button", { name: "Ver comparativo completo" }).click();
        await page.getByRole("rowheader", { name: "Fotos e variações" }).waitFor();
        await page.getByRole("button", { name: "Qual opção escolher?" }).click();
        const guide = page.getByRole("dialog", { name: "Como você quer vender?" });
        await guide.waitFor();
        await page.keyboard.press("Escape");
        await guide.waitFor({ state: "hidden" });
        await page.getByText("Posso alterar o visual depois?", { exact: true }).click();
        await page.getByText(/No painel você pode mudar cores/).waitFor();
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
      // Conta nova contrata antes do layout e prepara o tenant sem liberar pagamento.
      const existingStores = fixtures.stores;
      fixtures.stores = [];
      await page.reload();
      await page.getByRole("heading", { name: "Como vai se chamar sua loja?" }).waitFor();
      const brand = page.getByRole("textbox", { name: "Nome da marca" });
      await brand.fill("Ateliê Aurora");
      await page.getByText("atelie-aurora.kataluu.com.br").waitFor();
      assert.equal(await page.getByRole("button", { name: "Escolher layout" }).count(), 0);
      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/contratacao-inicial-${width}.png`,fullPage:true});
      assert.equal(await page.getByRole("button", { name: "Continuar para contratação" }).isEnabled(), true);
      await page.getByRole("button", { name: "Continuar para contratação" }).click();
      await page.getByText("Sua marca está reservada.").waitFor();
      assert.equal(await page.getByRole("heading", { name: "Sua assinatura está ativa" }).count(),0,
        "preparar marca não pode reaproveitar assinatura de outro tenant");
      await page.waitForTimeout(520);
      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/contratacao-preparada-${width}.png`,fullPage:true});
      assert.equal(fixtures.stores[0].slug, "atelie-aurora");
      assert.equal(fixtures.stores[0].onboarding_step, 6);
      assert.equal(await page.getByRole("button", { name: "Publicar minha vitrine" }).count(), 0);
      fixtures.stores = existingStores;
      // O onboarding deve permanecer editável antes do pagamento.
      const oldStep = fixtures.stores[0].onboarding_step;
      const existingSubscriptions = fixtures.subscriptions;
      fixtures.stores[0].onboarding_step = 2;
      fixtures.subscriptions = [];
      // Reopen the legacy editor explicitly: the preceding contract-first journey stays at /checkout.
      await page.goto(base + "/painel");
      await page.getByRole("heading", { name: "Escolha um layout" }).waitFor();
      if (width === 390) {
        assert.equal(await page.getByRole("button", { name: "Menu", exact: true }).count(), 0);
        assert.equal(await page.locator(".remote-onboard-steps").isVisible(), true,
          "etapas precisam estar visíveis no celular sem abrir menu");
        const fit = await page.locator(".remote-onboard-steps").evaluate(el => {
          const stepperRight = el.getBoundingClientRect().right;
          const markers = [...el.querySelectorAll(".remote-onboard-step span")];
          return {
            count: markers.length,
            right: Math.max(...markers.map(marker => marker.getBoundingClientRect().right)),
            stepperRight,
          };
        });
        assert.equal(fit.count, 3, "as três etapas devem existir");
        assert.ok(fit.right <= Math.min(width, fit.stepperRight) + 1,
          "a última etapa não pode ficar cortada no celular");
      }
      if (width === 1440) {
        const railColor = await page.locator(".merchant-sidebar").evaluate(element => getComputedStyle(element).backgroundColor);
        assert.equal(railColor, "rgb(23, 60, 152)", "barra lateral precisa manter o azul da referência");
      }
      assert.equal(await page.getByRole("link", { name: /^Ver demo de / }).count(), 2);
      await page.getByRole("radio", { name: "Moda", exact: true }).check();
      await page.getByRole("button", { name: "Ver prévia na minha vitrine" }).click();
      const onboardingPreview = page.getByRole("region", { name: "Prévia do layout Moda" });
      const previewTitle = onboardingPreview.getByRole("heading", { name: "Ateliê Exemplo", exact: true });
      await previewTitle.waitFor();
      assert.equal(await previewTitle.evaluate(node => getComputedStyle(node).color), "rgb(37, 34, 30)", "Moda preserva a tipografia escura da identidade aprovada");
      const firstTitle = onboardingPreview.locator(".vs-tile-title, .seg-title-button").first();
      assert.equal(await firstTitle.evaluate(node => getComputedStyle(node).backgroundColor), "rgba(0, 0, 0, 0)");
      assert.equal(await page.getByRole("radio", { name: "Moda", exact: true }).evaluate(node => node.getBoundingClientRect().width), 16);
      assert.equal(await onboardingPreview.evaluate(node => node.scrollWidth), await onboardingPreview.evaluate(node => node.clientWidth));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      if (process.env.UI_SCREENSHOTS) {
        await page.locator(".onboarding-layout-step").screenshot({path: `${process.env.UI_SCREENSHOTS}/onboarding-layout-${width}.png`});
      }
      const desktopPreview = page.getByRole("button", { name: "Computador", exact: true });
      if (await desktopPreview.isVisible()) {
        await desktopPreview.click();
        assert.equal(await onboardingPreview.getAttribute("data-view"), "desktop");
      }
      await firstTitle.click();
      const previewBack = onboardingPreview.getByRole("navigation", { name: "Localização do produto" }).getByRole("button", { name: "Início", exact: true });
      await previewBack.waitFor();
      await previewBack.click();
      await firstTitle.waitFor();
      await page.getByRole("button", { name: "Fechar prévia" }).click();
      assert.equal(await onboardingPreview.count(), 0);
      await page.getByRole("radio", {name: "Catálogo clássico", exact: true}).check();
      await page.getByRole("button", {name: "Continuar para assinatura"}).click();
      await page.getByRole("heading", {name: "Meu plano", exact: true}).waitFor();
      await page.goto(base + "/painel");
      await page.getByRole("heading", {name: "Escolha seu plano"}).waitFor();
      assert.equal(fixtures.stores[0].draft.layoutId, "classico");
      assert.match(await page.locator(".onboarding-finish-copy").innerText(), /escolha os limites na página Meu plano/);
      assert.equal(await page.getByRole("button", {name: "Novo produto"}).count(), 0);
      // Na etapa final sem pagamento, não pode editar/publicar produtos,
      // mas deve existir um caminho explícito para contratar a assinatura.
      fixtures.stores[0].onboarding_step = 6;
      await page.reload();
      await page.getByRole("heading", { name: "Escolha seu plano" }).waitFor();
      assert.equal(await page.getByRole("link", { name: "Escolher meu plano" }).getAttribute("href"), "/checkout");
      assert.equal(await page.getByRole("button", { name: "Publicar minha vitrine" }).count(), 0);
      assert.equal(await page.getByRole("button", { name: /Conectar/ }).count(), 0);
      assert.equal(await page.getByText("Mercado Pago").count(), 0);
      assert.equal(await page.getByText("Melhor Envio").count(), 0);
      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/onboarding-conclusao-${width}.png`, fullPage: true});
      await page.getByRole("button", { name: "Trocar layout" }).click();
      await page.getByRole("heading", { name: "Escolha um layout" }).waitFor();
      assert.equal(fixtures.stores[0].onboarding_step, 5);
      fixtures.stores[0].onboarding_step = 6;
      fixtures.stores[0].sales_mode = "storefront";
      await page.reload();
      await page.getByRole("heading", { name: "Escolha seu plano" }).waitFor();
      assert.equal(await page.getByRole("link", { name: "Escolher meu plano" }).getAttribute("href"), "/checkout");
      assert.equal(await page.getByText("Mercado Pago").count(), 0);
      assert.equal(await page.getByText("Melhor Envio").count(), 0);
      assert.equal(await page.getByRole("button", {name:"Usar catálogo por WhatsApp"}).count(), 1);
      fixtures.subscriptions = [{store_id:"demo-shop",status:"active",paid_until:"2099-01-01"}];
      await page.goto(base + "/painel?secao=produtos");
      await page.getByRole("heading", {name: "Produtos", exact: true}).waitFor();
      await page.getByRole("button", {name: "Publicar minha vitrine"}).and(page.locator(":enabled")).waitFor();
      assert.equal(await page.getByRole("heading", {name: "Escolha seu plano"}).count(), 0);
      fixtures.stores[0].sales_mode = "catalog";
      fixtures.stores[0].onboarding_step = oldStep;
      fixtures.subscriptions = existingSubscriptions;
      await page.goto(base + "/painel");
      await page.getByRole("heading", { name: "Visão geral" }).waitFor();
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
      const navigationForOrders=page.getByRole("navigation",{name:"Operação da loja"});
      await navigationForOrders.getByRole("button",{name:"Pedidos",exact:true}).click();
      await navigationForOrders.getByRole("link",{name:"Pedidos",exact:true}).click();
      await page.getByText("Nenhum pedido recebido.").waitFor();
      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/pedidos-${width}.png`, fullPage: true});
      if (width === 390) await page.getByRole("button",{name:"Menu",exact:true}).click();
      const navigationForProducts=page.getByRole("navigation",{name:"Operação da loja"});
      await navigationForProducts.getByRole("button",{name:"Produtos",exact:true}).click();
      await navigationForProducts.getByRole("link",{name:"Produtos",exact:true}).click();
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
      const integrationGroup=nav.getByRole("button",{name:"Integrações",exact:true});
      if(await integrationGroup.getAttribute("aria-expanded")==="false")await integrationGroup.click();
      await nav.getByRole("link",{name:"Mercado Pago e Melhor Envio",exact:true}).click();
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
      // A assinatura é uma área do lojista, não um console técnico do Asaas.
      await page.goto(base + "/checkout");
      await page.getByRole("heading", { name: "Meu plano", exact: true }).waitFor();
      await page.getByRole("heading", { name: "Planos para sua loja" }).waitFor();
      await page.locator(".my-plan-state").getByText("Ativo").waitFor();
      assert.equal(await page.getByText("01/01/2099").count(), 1);
      assert.equal(await page.getByText("Endereço da loja").count(), 0);
      assert.equal(await page.getByText("Gerar ou recuperar cobrança").count(), 0);
      assert.equal(await page.getByRole("button", { name: "Ver mensalidade" }).count(), 0,
        "loja sem assinatura Asaas não deve prometer renovação vinculada");
      assert.equal(await page.getByRole("article", { name: "Loja Virtual" })
        .getByText("Upgrade em breve").count(), 1);
      if (process.env.UI_SCREENSHOTS) await page.screenshot({
        path: `${process.env.UI_SCREENSHOTS}/meu-plano-ativo-${width}.png`, fullPage:true,
      });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      fixtures.stores[0].onboarding_step = 6;
      fixtures.subscriptions = [];
      await page.reload();
      await page.getByRole("button", { name: "Continuar para pagamento" }).waitFor();
      assert.equal(await page.getByLabel("CPF ou CNPJ fictício de teste").count(), 0);
      await page.getByRole("button", { name: "Continuar para pagamento" }).click();
      await page.getByLabel("CPF ou CNPJ fictício de teste").waitFor();
      const returnToPlans = page.getByRole("button", { name: "Voltar aos planos" });
      await returnToPlans.waitFor();
      assert.equal(await returnToPlans.evaluate(button => getComputedStyle(button).backgroundColor), "rgb(255, 255, 255)");
      await returnToPlans.hover();
      assert.ok(["rgb(255, 255, 255)", "rgb(240, 245, 254)"].includes(
        await returnToPlans.evaluate(button => getComputedStyle(button).backgroundColor),
      ));
      await page.addScriptTag({ content: axe.source });
      assert.deepEqual(await page.evaluate(async () => (await axe.run(".my-plan-form-actions", {
        runOnly: ["color-contrast"],
      })).violations.map(item => item.id)), []);
      if (process.env.UI_SCREENSHOTS) await page.locator(".my-plan-signup-form").screenshot({
        path: `${process.env.UI_SCREENSHOTS}/contraste-checkout-${width}.png`,
      });
      await returnToPlans.click();
      assert.equal(await page.getByLabel("CPF ou CNPJ fictício de teste").count(), 0);
      fixtures.stores[0].sales_mode = "storefront";
      await page.reload();
      await page.getByRole("article", { name: "Loja Virtual" }).getByText("Em preparação").waitFor();
      assert.equal(await page.getByRole("button", { name: "Continuar para pagamento" }).count(), 0);
      await page.getByRole("article", { name: "Catálogo" })
        .getByRole("button", { name: "Escolher este plano" }).click();
      await page.getByRole("button", { name: "Continuar para pagamento" }).waitFor();
      assert.equal(fixtures.stores[0].sales_mode, "catalog");
      fixtures.stores[0].onboarding_step = 7;
      fixtures.subscriptions = [{store_id:"demo-shop",status:"active",paid_until:"2099-01-01",monthly_cents:2990,hasProvider:true}];
      await page.reload();
      await page.getByRole("button", { name: "Ver mensalidade" }).click();
      const pixPanel = page.getByRole("region", { name: "Pague com Pix" });
      await pixPanel.getByRole("img", { name: "QR Code Pix desta mensalidade" }).waitFor();
      assert.equal(await pixPanel.getByLabel("Pix Copia e Cola").inputValue(), pixFixture.payload);
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
      await pixPanel.getByRole("button", { name: "Copiar código Pix" }).click();
      await pixPanel.getByRole("button", { name: "Código copiado" }).waitFor();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), pixFixture.payload);
      assert.equal(new URL(page.url()).pathname, "/checkout");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await page.addScriptTag({ content: axe.source });
      await pixPanel.evaluate(async element => {
        await Promise.all(element.getAnimations({ subtree: true })
          .filter(animation => animation.effect?.getTiming().iterations !== Infinity)
          .map(animation => animation.finished.catch(() => {})));
      });
      assert.deepEqual(await page.evaluate(async () => (await axe.run(".pix-checkout")).violations.map(item=>item.id)), []);
      if (process.env.UI_SCREENSHOTS) await pixPanel.screenshot({path: `${process.env.UI_SCREENSHOTS}/pix-${width}.png`});
      if (width === 390) {
        await pixPanel.getByRole("button", { name: "Fechar pagamento Pix" }).click();
        fixtures.stores[0].onboarding_step = 6;
        fixtures.subscriptions = [];
        await page.reload();
        await page.getByRole("button", { name: "Continuar para pagamento" }).click();
        await page.getByLabel("Nome para faturamento").fill("Pessoa de teste");
        await page.getByLabel("CPF ou CNPJ fictício de teste").fill("52998224725");
        await page.getByRole("button", { name: "Gerar mensalidade de teste" }).click();
        await pixPanel.waitFor();
        await page.locator(".my-plan-state").getByText("Aguardando pagamento").waitFor();
        paymentConfirmed = true;
        await page.getByText(/Pagamento confirmado! A mensalidade/).waitFor();
        await page.locator(".my-plan-state").getByText("Ativo").waitFor();
        const nextAfterPayment = page.getByRole("region", { name: "Sua assinatura está ativa" });
        assert.equal(await nextAfterPayment.getByRole("link", { name: "Criar produto" }).getAttribute("href"), "/painel?secao=produtos&novo=true");
        const configureAfterPayment = nextAfterPayment.getByRole("link", { name: "Configurar minha loja" });
        assert.equal(await configureAfterPayment.getAttribute("href"), "/painel?secao=configurar-loja");
        await configureAfterPayment.click();
        await page.getByRole("heading", { name: "Configurar catálogo", exact: true }).waitFor();
        fixtures.stores[0].onboarding_step = 7;
      }
      fixtures.subscriptions[0].hasProvider = false;
      await page.goto(base + "/painel?secao=previa");
      await page.getByRole("heading", { name: "Veja sua loja pelos olhos do cliente" }).waitFor();
      assert.equal(await page.locator('nav[aria-label="Operação da loja"] a').filter({ hasText: "Minha vitrine" })
        .getAttribute("target"), "_blank");
      const publicLinks = page.locator('a[href="https://demo-shop.kataluu.com.br/"]');
      assert.ok(await publicLinks.count() >= 2);
      for (const link of await publicLinks.all()) assert.equal(await link.getAttribute("target"), "_blank");
      const device = page.getByRole("group", { name: "Largura da visualização" });
      await device.getByRole("button", { name: "Celular" }).click();
      assert.equal(await page.locator(".store-preview-stage").getAttribute("data-device"), "mobile");
      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/minha-vitrine-${width}.png`, fullPage:true});
      await device.getByRole("button", { name: "Desktop" }).click();
      assert.equal(await page.locator(".store-preview-stage").getAttribute("data-device"), "desktop");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      fixtures.stores[0].onboarding_step = 2;
      fixtures.subscriptions = [];
      await page.goto(base + "/painel");
      await page.getByRole("heading", { name: "Escolha um layout" }).waitFor();
      if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/onboarding-${width}.png`,fullPage:true});
      await page.getByRole("radio", {name: "Catálogo clássico", exact: true}).check();
      await page.getByRole("button", {name: "Continuar para assinatura"}).click();
      await page.getByRole("heading", {name: "Meu plano", exact: true}).waitFor();
      await page.goto(base + "/painel");
      await page.getByRole("heading", {name: "Escolha seu plano"}).waitFor();
      await page.reload();
      await page.getByRole("heading", {name: "Escolha seu plano"}).waitFor();
      await page.getByRole("button", {name: "Trocar layout"}).click();
      await page.getByRole("heading", {name: "Escolha um layout"}).waitFor();
      assert.equal(await page.getByRole("radio", {name: "Catálogo clássico", exact: true}).isChecked(), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      for (const [slug, category] of [
        ["~geral", "Casa e mesa"], ["~colecoes", "Blusas"], ["~fitness", "Creatina"],
        ["~sneakers", "Corrida"], ["~rituais", "Perfumaria"],
      ]) {
        await page.goto(base + "/loja/" + slug);
        const store = page.locator(".vs-store, .fit-store, .seg-store");
        await store.locator(".vs-tile, .fit-card, .seg-card").first().waitFor();
        assert.equal(await store.locator(".vs-tile, .fit-card, .seg-card").count(), 20);
        assert.equal(await store.locator(".vs-feature img, .fit-banner img, .seg-banner img").evaluate(async image => {
          await image.decode();
          return image.naturalWidth > 0;
        }), true);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, slug + " com rolagem lateral");
        await page.addScriptTag({ content: axe.source });
        assert.deepEqual(await page.evaluate(async () => (await axe.run()).violations.map(item => item.id)), []);
        if (process.env.UI_SCREENSHOTS) await page.screenshot({path: `${process.env.UI_SCREENSHOTS}/${slug}-${width}.png`});
        const categoryButton = page.getByRole("button", { name: category, exact: true }).or(page.getByRole("button", { name: `Ver categoria ${category}`, exact: true })).first();
        for (let attempt = 0; attempt < 5 && (await categoryButton.getAttribute("aria-pressed")) !== "true"; attempt++) {
          await categoryButton.click();
          await store.locator(".vs-store-intro, .fit-section-title small, [data-store-count]").filter({ hasText: "5 produtos" }).waitFor({ timeout: 800 }).catch(() => {});
        }
        assert.equal(await store.locator(".vs-store-intro, .fit-section-title small, [data-store-count]").innerText(), "5 produtos", slug);
        assert.equal(await store.locator(".vs-tile, .fit-card, .seg-card").count(), 5);
        if (process.env.UI_SCREENSHOTS && [390, 1440].includes(width)) {
          const folder = process.env.UI_SCREENSHOTS;
          await page.screenshot({path: `${folder}/${slug}-categoria-${width}.png`});
          await store.locator(".vs-tile h3 a, .fit-card h3 a, .seg-card h3 a").first().click();
          await store.locator(".vs-detail h1, .fit-detail h1, .seg-detail h1").waitFor();
          const galleryImage = store.locator(".seg-gallery > .seg-photo img, .fit-gallery > .fit-image-frame img, .vs-gallery > .vs-media img").first();
          assert.equal(await galleryImage.evaluate(async img => { await img.decode(); return getComputedStyle(img).objectFit; }), "contain", slug + " precisa mostrar a foto inteira");
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, slug + " produto com rolagem lateral");

          await page.screenshot({path: `${folder}/${slug}-produto-${width}.png`});
          const zoom=store.getByRole("button",{name:"Ampliar foto do produto",exact:true});
          await zoom.click();
          const title=await store.locator(".fit-detail h1,.seg-detail h1").innerText();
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
          await store.getByRole("button", { name: /^(Adicionar ao carrinho|Comprar)$/ }).click();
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
      await page.goto(base + "/loja/demonstracao");
      await page.waitForURL("**/loja/~geral");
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
