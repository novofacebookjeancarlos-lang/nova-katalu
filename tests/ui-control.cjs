const { chromium } = require("playwright");
const axe = require("axe-core");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");

const base = "http://127.0.0.1:4189";
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "dev", "--host", "127.0.0.1", "--port", "4189", "--strictPort"], {
  env: { ...process.env, VITE_SUPABASE_URL: "https://vitrina-test.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "test-key" },
  stdio: "ignore",
});

async function ready() {
  for (let attempt = 0; attempt < 50 && server.exitCode === null; attempt++) {
    if (await fetch(base).then(response => response.ok, () => false)) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error("O servidor local de teste não iniciou.");
}

(async () => {
  await ready();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
  try {
    for (const width of [1440, 1920, 768, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.addInitScript(() => localStorage.setItem("sb-vitrina-test-auth-token", JSON.stringify({
        access_token: "test-token", token_type: "bearer", refresh_token: "test", expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id: "demo-admin", aud: "authenticated", email: "admin@example.test" },
      })));
      const store = { id: "demo-store", slug: "loja-exemplo", email: "lojista@example.test", suspended_at: null, subscription: "active", paid_until: "2099-01-01" };
      const events = [];
      let admin = true;
      let locked=false;
      let unlockAttempts=0;
      let registryReads = 0;
      let metricsReads = 0;
      const mutations = [];
      await page.route("https://vitrina-test.supabase.co/**", route => {
        const key = new URL(route.request().url()).pathname.split("/").at(-1);
        if(key==="control_account_allowed")return route.fulfill({json:true});
        if(key==="control_personalized_trial_campaign")return route.fulfill({json:{enabled:false,eligibleFrom:"2026-12-01T00:00:00Z",granted:0,active:0}});
        if(key==="control_operations_overview")return route.fulfill({json:{generated_at:"2026-12-01T12:00:00Z",database_bytes:102400,accounts:2,stores:1,products:1,orders:0,billing_environment:"production",billing_events_24h:1,billing_last_event:null,storefront_events_24h:0,storefront_last_event:null,payment_overdue:0,email_pending:0,email_retries:0,ai_review:0,domains_pending:0,commerce_connections:0,commerce_expired:0}});
        if(key==="control_support_store")return route.fulfill({json:{id:store.id,slug:store.slug,name:"Loja Exemplo",mode:"catalog",onboarding_step:7,published:true,suspended:false,account_blocked:false,access_allowed:true,owner_confirmed:true,products:1,orders:0,plan:null,payments:[],connections:[],domain:null,feed:null,notes:[]}});
        if(key==="control_store_courtesy")return route.fulfill({json:{eligible:false,products:150,photos:5,monthly_cents:1790,mode:"catalog",valid_until:null,active:false,reason:null,paid_until:"2099-01-01"}});
        if(key==="control_accounts"){const query=route.request().postDataJSON();if(query.filter_status==="expired")return route.fulfill({json:{total:0,counts:{all:2,with_store:1,without_store:1,blocked:0},rows:[]}});return route.fulfill({json:{total:query.filter_status==="with_store"?31:1,counts:{all:2,with_store:1,without_store:1,blocked:0},rows:[{id:"10000000-0000-4000-8000-000000000005",email:"sem-loja@example.test",name:"Conta sem loja",created_at:"2026-12-01T12:00:00Z",last_sign_in_at:null,confirmed:true,administrator:false,blocked:false,block_reason:null,store_id:null,slug:null,sales_mode:null,suspended_at:null,subscription:null,paid_until:null,monthly_cents:null,provider_environment:null,store_status:"without_store",sessions:0}]}});}
        if(key==="control_account_history")return route.fulfill({json:{total:events.length,rows:events.map(e=>({...e,target_id:e.store_id,actor_email:"admin@example.test",outcome:"completed",area:"loja"}))}});
        if(key==="unlock_control_code"){unlockAttempts++;return route.fulfill({json:false});}
        if (key === "is_platform_admin") return route.fulfill({ json: admin&&!locked });
        if (key === "control_stores") { registryReads++; return route.fulfill({ json: [store] }); }
        if (key === "control_metrics") { metricsReads++; return route.fulfill({ json: [{
          stores_total: 1, subscriptions_active: store.suspended_at ? 0 : 1,
          paid_revenue_30d_cents: 5000, paid_charges_30d: 1,
        }] }); }
        if(key==="has_platform_admin_membership")return route.fulfill({json:admin});
        if(key==="control_usage")return route.fulfill({json:{clients:1,accounts:1,products:3,photos:5,published:1,byProducts:[{id:"fixture-owner",email:store.email,stores:1,products:3,photos:5}],byPhotos:[{id:"fixture-owner",email:store.email,stores:1,products:3,photos:5}],stores:[{slug:store.slug,name:"Loja Exemplo",email:store.email,products:3,photos:5,categories:1}]}});
        if(key==="control_finance")return route.fulfill({json:{paid:5000,pending:0,late:0,reversed:0,total:1,rows:[{slug:store.slug,provider_payment_id:"fixture-charge",store_id:store.id,amount_cents:5000,status:"paid",due_on:"2026-12-01"}]}});
        if(key==="control_store_detail")return route.fulfill({json:{id:store.id,slug:store.slug,name:"Loja Exemplo",email:store.email,createdAt:"2026-12-01",published:true,suspendedAt:store.suspended_at,step:7,mode:"catalog",usage:{products:1,visible_products:1,photos:1,categories:1},subscription:{status:"active",paidUntil:null,monthlyCents:500,environment:"production"},products:[{id:"fixture-product",name:"Produto exemplo",price_cents:5000,sale_price_cents:null,photos:1,photo_url:"/store-demos/moda-4-1.webp",visible:true}],charges:[],events}});
        if (key === "control_charges") return route.fulfill({ json: [{ provider_payment_id: "fixture-charge", store_id: store.id, amount_cents: 5000, status: "paid", due_on: "2026-12-01" }] });
        if (key === "admin_events") return route.fulfill({ json: events });
        if (key === "control_store_status") {
          const payload = route.request().postDataJSON();
          mutations.push(payload);
          const occurred_at = "2026-12-01T12:00:00.000Z";
          store.suspended_at = payload.suspended ? occurred_at : null;
          events.unshift({ id: "fixture-event-" + mutations.length, store_id: store.id, actor_id: "demo-admin",
            action: payload.suspended ? "suspended" : "reactivated", reason: payload.reason, occurred_at });
          return route.fulfill({ json: null });
        }
        return route.fulfill({ json: false });
      });

      await page.route("**/api/control/accounts",route=>{const op=route.request().postDataJSON().op;if(op==="platform_status")return route.fulfill({json:{checkedAt:"2026-12-01T12:00:00Z",checks:[{name:"Supabase",enabled:true,configured:true,verified:true,detail:"Verificado"}]}});if(op==="storage_inventory")return route.fulfill({json:{checkedAt:"2026-12-01T12:00:00Z",complete:true,pages:1,objects:2,bytes:3072,rows:[{id:store.id,slug:store.slug,objects:2,bytes:3072,productUrls:1}]}});return route.fulfill({json:{owner:true,refundsEnabled:false}});});
      async function navigate(name){if(width<=760)await page.getByRole("button",{name:"Menu",exact:true}).click();await page.getByRole("link",{name,exact:true}).click();}
      await page.goto(base + "/control");
      await page.getByRole("heading", { name: "Visão geral" }).waitFor();
      await page.getByText(/50,00/).first().waitFor();
      const controlPalette = await page.locator('.katalu-admin[data-kind="control"]').evaluate(element => {
        const style = getComputedStyle(element);
        const rail = getComputedStyle(document.querySelector(".ka-rail"));
        return { canvas: style.backgroundColor, font: style.fontFamily, rail: rail.backgroundColor };
      });
      assert.equal(controlPalette.canvas, "rgb(243, 245, 249)");
      assert.equal(controlPalette.rail, "rgb(255, 255, 255)");
      assert.match(controlPalette.font, /DM Sans/);
      if (process.env.CONTROL_SCREENSHOTS) await page.screenshot({path: `${process.env.CONTROL_SCREENSHOTS}/control-visao-geral-${width}.png`,fullPage:true});
      await page.addScriptTag({ content: axe.source });
      assert.deepEqual(await page.evaluate(async () => (await axe.run()).violations.map(item => item.id)), []);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);

      await navigate("Lojas e proprietários");
      await page.getByRole("rowheader", { name: store.slug }).waitFor();
      const search = page.getByRole("searchbox",{name:"Buscar por loja ou e-mail"});
      await search.fill("sem resultados");
      await page.getByText("Nenhuma loja corresponde aos filtros.").waitFor();
      await search.clear();
      await page.getByRole("group",{name:"Filtrar situação da loja"}).getByRole("button",{name:/Suspensas/}).click();
      await page.getByText("Nenhuma loja corresponde aos filtros.").waitFor();
      await page.getByRole("button",{name:"Limpar filtros"}).click();
      if(width>580){await page.getByRole("button",{name:"Loja",exact:true}).click();assert.equal(await page.getByRole("columnheader",{name:"Loja",exact:true}).getAttribute("aria-sort"),"ascending");}
      await page.getByRole("button", { name: "Suspender loja-exemplo" }).click();
      const suspension = page.getByRole("dialog", { name: "Suspender loja" });
      await suspension.getByRole("textbox", { name: "Motivo" }).fill("Teste de auditoria");
      await suspension.getByRole("button", { name: "Confirmar suspensão" }).click();
      await page.getByRole("button", { name: "Reativar loja-exemplo" }).waitFor();
      assert.deepEqual(mutations[0], { shop: store.id, suspended: true, reason: "Teste de auditoria" });
      if (process.env.CONTROL_SCREENSHOTS) await page.screenshot({ path: `${process.env.CONTROL_SCREENSHOTS}/control-lojas-${width}.png` });

      await page.getByRole("link",{name:"Ver detalhes de loja-exemplo"}).click();
      await page.getByRole("heading",{name:"Loja Exemplo",exact:true}).waitFor();
      const thumb=page.locator(".control-report .product-thumbnail img").first();
      await thumb.waitFor();
      assert.equal(await thumb.getAttribute("src"),"/store-demos/moda-4-1.webp");
      await page.getByRole("navigation",{name:"Seções da loja"}).getByRole("button",{name:"Mensalidades"}).click();
      await page.getByRole("heading",{name:"Mensalidades recentes"}).waitFor();
      await page.getByRole("navigation",{name:"Seções da loja"}).getByRole("button",{name:"Plano e cortesia"}).click();
      await page.getByRole("heading",{name:"Plano, limites e acesso de cortesia"}).waitFor();
      await page.getByRole("heading",{name:"Agendar upgrade do plano"}).waitFor();
      assert.equal(await page.getByRole("button",{name:"Agendar upgrade"}).isDisabled(),true);
      await navigate("Uso da plataforma");
      await page.getByRole("button",{name:"Quantidade de imagens"}).click();
      assert.equal(await page.getByRole("button",{name:"Quantidade de imagens"}).getAttribute("aria-pressed"),"true");
      await navigate("Usuários cadastrados");
      await page.getByText("sem-loja@example.test",{exact:true}).waitFor();
      const searchGeometry=await page.locator(".account-filters").evaluate(el=>{const input=el.querySelector("input[type=search]"),wrapper=input.parentElement,select=el.querySelector("select"),submit=el.querySelector("button[type=submit]");return {border:getComputedStyle(input).borderTopWidth,outerBorder:getComputedStyle(wrapper).borderTopWidth,searchHeight:wrapper.getBoundingClientRect().height,selectHeight:select.getBoundingClientRect().height,buttonHeight:submit.getBoundingClientRect().height,bottomDifference:Math.abs(wrapper.getBoundingClientRect().bottom-select.getBoundingClientRect().bottom)};});
      assert.equal(searchGeometry.border,"0px");assert.equal(searchGeometry.outerBorder,"1px");assert.equal(searchGeometry.searchHeight,searchGeometry.selectHeight);assert.equal(searchGeometry.selectHeight,searchGeometry.buttonHeight);if(width>1000)assert.ok(searchGeometry.bottomDifference<=1);
      assert.equal(await page.locator(".account-registry .ctrl-pagination").count(),1);
      assert.equal(await page.getByRole("button",{name:"Próxima página",exact:true}).count(),0);
      await page.getByLabel("Situação",{exact:true}).selectOption("expired");
      await page.getByText("Nenhum usuário encontrado.",{exact:true}).waitFor();
      assert.equal(await page.locator(".account-registry .ctrl-pagination button").count(),0);
      if(process.env.CONTROL_SCREENSHOTS)await page.screenshot({path:process.env.CONTROL_SCREENSHOTS+"/control-usuarios-vazio-"+width+".png",fullPage:true});
      await page.getByLabel("Situação",{exact:true}).selectOption("with_store");
      await page.getByRole("button",{name:"Próxima página",exact:true}).waitFor();
      assert.equal(await page.getByRole("button",{name:"Página anterior",exact:true}).isDisabled(),true);
      const nextBackground=await page.getByRole("button",{name:"Próxima página",exact:true}).evaluate(el=>getComputedStyle(el).backgroundColor);
      assert.equal(nextBackground,"rgb(255, 255, 255)");
      await page.getByRole("button",{name:"Próxima página",exact:true}).click();
      await page.locator(".ctrl-page-number").getByText("2 / 2",{exact:true}).waitFor();
      assert.equal(await page.getByRole("button",{name:"Próxima página",exact:true}).isDisabled(),true);
      await page.getByLabel("Situação",{exact:true}).selectOption("");
      await page.getByText("sem-loja@example.test",{exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      await page.getByRole("button",{name:"Gerenciar",exact:true}).click();
      const userDrawer=page.getByRole("dialog",{name:"Detalhes da conta"});
      await userDrawer.getByText("Sem loja vinculada").waitFor();
      assert.equal(await userDrawer.getByRole("button",{name:"Excluir conta",exact:true}).isEnabled(),true);
      await userDrawer.getByRole("button",{name:"Conceder acesso administrativo"}).waitFor();
      const actionStyles=await userDrawer.locator(".ctrl-account-action").evaluateAll(items=>items.map(el=>({danger:el.dataset.danger==="true",background:getComputedStyle(el).backgroundColor,color:getComputedStyle(el).color,width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})));
      assert.ok(actionStyles.length>=6);assert.ok(actionStyles.every(s=>s.background==="rgb(255, 255, 255)"&&s.height>=44));assert.ok(actionStyles.filter(s=>s.danger).every(s=>s.color==="rgb(165, 44, 58)"));
      await page.addScriptTag({content:axe.source});
      assert.deepEqual(await userDrawer.evaluate(async el=>(await axe.run(el)).violations.map(v=>v.id)),[]);
      if(process.env.CONTROL_SCREENSHOTS)await page.screenshot({path:process.env.CONTROL_SCREENSHOTS+"/control-usuario-detalhes-"+width+".png"});
      await page.keyboard.press("Escape");
      await userDrawer.waitFor({state:"hidden"});
      if(process.env.CONTROL_SCREENSHOTS)await page.screenshot({path:`${process.env.CONTROL_SCREENSHOTS}/control-usuarios-${width}.png`,fullPage:true});
      await navigate("Planos e configurações");
      await page.getByRole("heading",{name:"Campanha de 30 dias de cortesia"}).waitFor();
      await page.getByText("Desabilitada",{exact:true}).waitFor();
      assert.equal(await page.getByRole("button",{name:"Salvar campanha"}).isDisabled(),true);
      await navigate("Operação e suporte");
      await page.getByRole("combobox",{name:"Loja",exact:true}).selectOption(store.id);
      await page.getByRole("heading",{name:"Notas internas de atendimento"}).waitFor();
      await page.getByRole("button",{name:"Monitoramento",exact:true}).click();
      await page.getByRole("heading",{name:"Integrações e configuração"}).waitFor();
      await page.getByRole("button",{name:"Armazenamento",exact:true}).click();
      await page.getByRole("button",{name:"Consultar R2"}).click();
      await page.getByText(/Todas as páginas desse prefixo/).waitFor();
      await page.getByRole("button",{name:"Backup e exportação",exact:true}).click();
      await page.getByRole("button",{name:"Exportar diagnóstico JSON"}).waitFor();
      await navigate("Financeiro");
      await page.getByRole("cell", { name: "Paga",exact:true }).waitFor();
      if (process.env.CONTROL_SCREENSHOTS) await page.screenshot({path: `${process.env.CONTROL_SCREENSHOTS}/control-cobrancas-${width}.png`,fullPage:true});
      await page.getByLabel("Vencimento inicial").fill("2026-12-31");
      await page.getByLabel("Vencimento final").fill("2026-12-01");
      await page.getByRole("button",{name:"Aplicar filtros"}).click();
      await page.getByRole("alert").filter({hasText:"A data inicial"}).waitFor();
      await page.getByRole("button",{name:"Limpar filtros"}).click();
      await page.getByRole("cell",{name:"Paga",exact:true}).waitFor();
      await navigate("Histórico administrativo");
      await page.getByRole("cell", { name: "Teste de auditoria" }).waitFor();
      if (process.env.CONTROL_SCREENSHOTS) await page.screenshot({path: `${process.env.CONTROL_SCREENSHOTS}/control-auditoria-${width}.png`,fullPage:true});
      await navigate("Biblioteca de interface");
      await page.getByRole("heading", { name: "Design system Katálu" }).waitFor();
      await page.getByRole("button", { name: "Abrir diálogo" }).click();
      const galleryDialog = page.getByRole("dialog", { name: "Diálogo de demonstração" });
      await galleryDialog.waitFor();
      await galleryDialog.getByRole("button", { name: "Confirmar" }).click();
      await galleryDialog.waitFor({ state: "hidden" });
      await page.getByText("Exemplo confirmado", { exact: false }).waitFor();
      await page.addScriptTag({ content: axe.source });
      const galleryViolations = await page.evaluate(async () => (await axe.run()).violations.map(item => ({ id: item.id, targets: item.nodes.map(node => node.target.join(" ")) })));
      assert.deepEqual(galleryViolations, [], "Biblioteca precisa passar integralmente pela auditoria de acessibilidade");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, "Biblioteca com rolagem lateral");
      if (process.env.CONTROL_SCREENSHOTS) await page.screenshot({path: `${process.env.CONTROL_SCREENSHOTS}/design-system-${width}.png`,fullPage:true});
      locked=true;
      await page.goto(base+"/control");
      await page.getByRole("heading",{name:"Código de acesso ao Control"}).waitFor();
      await page.getByLabel("Código de acesso",{exact:true}).fill("codigo-de-teste-invalido");
      await page.getByRole("button",{name:"Mostrar código de acesso"}).click();
      assert.equal(await page.getByLabel("Código de acesso",{exact:true}).getAttribute("type"),"text");
      await page.getByRole("button",{name:"Entrar no Control",exact:true}).click();
      await page.getByRole("alert").filter({hasText:"Código inválido"}).waitFor();
      assert.equal(unlockAttempts,1);
      if(process.env.CONTROL_SCREENSHOTS)await page.screenshot({path:`${process.env.CONTROL_SCREENSHOTS}/control-codigo-${width}.png`});
      locked=false;
      admin = false;
      const readsBeforeDenial = registryReads;
      const metricsBeforeDenial = metricsReads;
      await page.goto(base + "/control");
      await page.getByRole("heading", { name: "Acesso reservado a administradores" }).waitFor();
      if (process.env.CONTROL_SCREENSHOTS) await page.screenshot({path: `${process.env.CONTROL_SCREENSHOTS}/control-acesso-negado-${width}.png`,fullPage:true});
      assert.equal(registryReads, readsBeforeDenial);
      assert.equal(metricsReads, metricsBeforeDenial, "RPC global não pode ser chamada sem papel admin");
      await page.close();
      const guest=await browser.newPage({viewport:{width,height:900}});
      let rejected=0;
      await guest.route("https://vitrina-test.supabase.co/**",route=>{const path=new URL(route.request().url()).pathname;if(path.endsWith("/token")){rejected++;return route.fulfill({status:400,json:{error_code:"invalid_credentials",msg:"Invalid login credentials"}});}return route.fulfill({json:{}});});
      await guest.goto(base+"/control");
      await guest.getByRole("heading",{name:"Entrar no Control",exact:true}).waitFor();
      await guest.getByLabel("E-mail administrativo",{exact:true}).fill("admin@example.test");
      await guest.getByLabel("Senha",{exact:true}).fill("invalid-demo-password");
      await guest.getByRole("button",{name:"Mostrar senha",exact:true}).click();
      assert.equal(await guest.getByLabel("Senha",{exact:true}).getAttribute("type"),"text");
      await guest.getByRole("button",{name:"Entrar no Control",exact:true}).click();
      await guest.getByRole("alert").filter({hasText:"Confira suas credenciais"}).waitFor();
      assert.equal(rejected,1);
      assert.equal(await guest.evaluate(()=>document.documentElement.scrollWidth),width);
      if(process.env.CONTROL_SCREENSHOTS)await guest.screenshot({path:`${process.env.CONTROL_SCREENSHOTS}/control-login-${width}.png`,fullPage:true});
      await guest.close();
      console.log(`Control ${width}px: navegação, acessibilidade, busca, suspensão, auditoria e acesso negado`);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => server.kill());
