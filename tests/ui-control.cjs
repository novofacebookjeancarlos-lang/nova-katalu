const { chromium } = require("playwright");
const axe = require("axe-core");
const assert = require("node:assert/strict");
const fs=require("node:fs");const path=require("node:path");
const { spawn } = require("node:child_process");

const base = "http://127.0.0.1:4189";
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "dev", "--host", "127.0.0.1", "--port", "4189", "--strictPort"], {
  env: { ...process.env, VITE_SUPABASE_URL: "https://vitrina-test.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "test-key" },
  stdio: "ignore",
});

const expanded=process.env.F04B_EXPECT_TAILADMIN==="1";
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

async function assertTailadmin(page,scope,label,width){
 const root=page.locator(scope);await root.waitFor();
 await page.evaluate(()=>document.fonts.ready);
 const theme=await root.evaluate(el=>({font:getComputedStyle(el).fontFamily,blue:getComputedStyle(el).getPropertyValue("--vt-blue").trim()}));
 assert.match(theme.font,/Outfit/);assert.equal(theme.blue,"#465fff");
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,label+" overflow");
}
// Snapshot the final metric values, not a transient requestAnimationFrame count.
// The same script runs against the baseline and candidate.
async function settleControlMetrics(page){
 await page.evaluate(()=>document.fonts.ready);
 await page.waitForFunction(()=>Array.from(document.querySelectorAll(".kd-metric strong > .sr-only, .ctrl-overview-highlight > strong > .sr-only, .ctrl-distribution-total strong > .sr-only")).every(el=>el.nextElementSibling?.getAttribute("aria-hidden")==="true"&&el.nextElementSibling.textContent===el.textContent));
}
async function extraCapture(page,label,width,audit=false){
 await page.evaluate(()=>document.fonts.ready);
 if(audit){
  await page.addScriptTag({content:axe.source});
  const issues=await page.evaluate(async()=> (await axe.run(document.body)).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})));
  recordViolations(width,label,issues);
 }
 const scrollWidth=await page.evaluate(()=>document.documentElement.scrollWidth);
 if(scrollWidth!==width)recordFailure(width,label,{overflow:scrollWidth});
 const dir=process.env.F04B_EXTRA_SCREENSHOTS;
 if(dir){await settleControlMetrics(page);fs.mkdirSync(dir,{recursive:true});await page.screenshot({path:path.join(dir,label+"-"+width+".png"),animations:"disabled",fullPage:true});}
}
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
    for (const width of (process.env.EVA_VIEWPORTS ? process.env.EVA_VIEWPORTS.split(',').map(Number).filter(w=>[375,390,768,1280,1440,1920].includes(w)) : [1440, 1920, 768, 390])) {
      await collectCase(width,"control-viewport",async()=>{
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
        if(key==="user")return route.fulfill({json:{id:"demo-admin",aud:"authenticated",email:"admin@example.test",email_confirmed_at:"2026-12-01T12:00:00Z",factors:[{id:"80000000-0000-4000-8000-000000000003",factor_type:"totp",friendly_name:"Authenticator test",status:"verified",created_at:"2026-12-01T12:00:00Z",updated_at:"2026-12-01T12:00:00Z"}]}});
        if(key==="challenge")return route.fulfill({json:{id:"challenge-test",type:"totp",expires_at:Math.floor(Date.now()/1000)+300}});
        if(key==="verify"){unlockAttempts++;return route.fulfill({status:400,json:{error_code:"mfa_verification_failed",msg:"Invalid code"}});}

        if(key==="control_personalized_trial_campaign")return route.fulfill({json:{enabled:false,eligibleFrom:"2026-12-01T00:00:00Z",granted:0,active:0}});
        if(key==="control_operations_overview")return route.fulfill({json:{generated_at:"2026-12-01T12:00:00Z",database_bytes:102400,accounts:2,stores:1,products:1,orders:0,billing_environment:"production",billing_events_24h:1,billing_last_event:null,storefront_events_24h:0,storefront_last_event:null,payment_overdue:0,email_pending:0,email_retries:0,ai_review:0,domains_pending:0,commerce_connections:0,commerce_expired:0}});
        if(key==="control_operation_alerts")return route.fulfill({json:{outcomes:[{operation:"shipping_quote",outcome:"error",count:1}],monthlyQuotaBytes:1000000,quotaWarningCount:1,quotaWarnings:[{id:store.id,slug:store.slug,bytes:850000}]}});
        if(key==="control_billing_reconciliation")return route.fulfill({json:{total:1,rows:[{id:"fixture-pending",priority:1,reason:"pending",payment_id:null,slug:store.slug,status:"late",amount_cents:5000,due_on:"2026-12-01",attention_since:"2026-12-01T12:00:00Z",can_reconcile:false}]}});
        if(key==="control_support_store")return route.fulfill({json:{id:store.id,slug:store.slug,name:"Loja Exemplo",mode:"catalog",onboarding_step:7,published:true,suspended:false,account_blocked:false,access_allowed:true,owner_confirmed:true,products:1,orders:0,plan:null,payments:[{amount_cents:5000,status:"paid",due_on:"2026-12-01",observed_at:"2026-12-01T12:00:00Z"}],connections:[{provider:"mercadopago",environment:"production",connected_at:"2026-12-01T12:00:00Z",expires_at:"2099-01-01T12:00:00Z"}],domain:null,feed:null,notes:[{id:"fixture-note",reason:"Diagnóstico de teste",occurred_at:"2026-12-01T12:00:00Z",actor_email:"admin@example.test"}]}});
        if(key==="control_store_courtesy")return route.fulfill({json:{eligible:false,products:150,photos:5,monthly_cents:1790,mode:"catalog",valid_until:null,active:false,reason:null,paid_until:"2099-01-01"}});
        if(key==="control_accounts")return route.fulfill({json:{total:1,counts:{all:2,with_store:1,without_store:1,blocked:0},rows:[{id:"10000000-0000-4000-8000-000000000005",email:"sem-loja@example.test",name:"Conta sem loja",created_at:"2026-12-01T12:00:00Z",last_sign_in_at:null,confirmed:true,administrator:false,blocked:false,block_reason:null,store_id:null,slug:null,sales_mode:null,suspended_at:null,subscription:null,paid_until:null,monthly_cents:null,provider_environment:null,store_status:"without_store",sessions:0}]}});
        if(key==="control_account_history")return route.fulfill({json:{total:events.length,rows:events.map(e=>({...e,target_id:e.store_id,actor_email:"admin@example.test",outcome:"completed",area:"loja"}))}});
        if(key==="unlock_control_code"){throw Error("Shared code must not be called");}
        if (key === "is_platform_admin" || key==="control_verified_admin_session") return route.fulfill({ json: admin&&!locked });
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

      await page.route("**/api/control/accounts",route=>{const op=route.request().postDataJSON().op;if(op==="platform_status")return route.fulfill({json:{checkedAt:"2026-12-01T12:00:00Z",checks:[{name:"Supabase",enabled:true,configured:true,verified:true,detail:"Verificado"}]}});if(op==="storage_inventory")return route.fulfill({json:{checkedAt:"2026-12-01T12:00:00Z",complete:true,cursor:null,pages:1,objects:2,bytes:3072,rows:[{id:store.id,slug:store.slug,objects:2,bytes:3072,productUrls:1,candidateObjects:0,candidateBytes:0}]}});return route.fulfill({json:{owner:true,refundsEnabled:false}});});
      const offers=[{code:"plan.catalog.base",name:"Catálogo",kind:"base",mode:"catalog",
        products:100,photosPerProduct:5,service:null,dependencies:[],maxQuantity:1,
        privateStoreId:null,status:"available",publishedOfferId:"11111111-1111-4111-8111-111111111111",
        publishedVersion:"v1",monthlyUnitCents:1490,salesEnabled:true,featureEnabled:true}];
      const requests=[];
      await page.route("**/api/control/commercial**",route=>{
       if(route.request().method()==="GET")return route.fulfill({json:{offers,state:null}});
       const body=route.request().postDataJSON();requests.push(body);
       if(body.action==="publish"){
        assert.equal(body.code,"plan.catalog.base");assert.equal(body.monthlyCents,1990);
        assert.equal(body.salesEnabled,false,"Publicar preço não pode abrir vendas automaticamente");
        offers[0]={...offers[0],publishedVersion:body.version,monthlyUnitCents:body.monthlyCents,salesEnabled:false};
        return route.fulfill({json:{offerId:"11111111-1111-4111-8111-111111111111"}});
       }
       if(body.action==="availability"){
        assert.equal(body.code,"plan.catalog.base");
        offers[0]={...offers[0],salesEnabled:body.salesEnabled,featureEnabled:body.featureEnabled};
        return route.fulfill({json:{ok:true}});
       }
       return route.fulfill({status:409,json:{message:"Operação não prevista no cenário"}});
      });
      const screens=[
       ["resumo","Visão geral"],["usuarios","Usuários cadastrados"],["lojas","Lojas e proprietários"],
       ["configuracoes","Planos e configurações"],["cobrancas","Financeiro"],["seguranca","Segurança e sessões"],
       ["auditoria","Histórico administrativo"]
      ];
      if(expanded)screens.push(["assinaturas","Assinaturas"],["uso","Uso da plataforma"],["operacao","Operação e suporte"],["componentes","Biblioteca de interface"]);
      for(const [area,heading] of screens){
       await collectCase(width,"control-"+area,async()=>{
       await page.goto(base+"/control"+(area==="resumo"?"":"?secao="+area));
       await page.getByRole("heading",{name:heading,exact:true}).first().waitFor({timeout:20000});
       if(area==="configuracoes"){
        await page.getByRole("rowheader",{name:/Catálogo/}).waitFor();
        await page.getByText(/14,90/).waitFor();
        await page.getByText("Disponível",{exact:true}).waitFor();
        if(width===390){
         await page.getByRole("button",{name:"Publicar versão"}).click();
         await page.getByLabel("Nova versão").fill("v2");
         await page.getByLabel("Valor mensal (R$)").fill("19,90");
         await page.getByRole("button",{name:"Publicar versão com vendas pausadas"}).click();
         await page.getByText(/Revisão do preço registrada no servidor/).waitFor();
         await page.getByText(/19,90/).waitFor();
         await page.getByText("Não disponível",{exact:true}).waitFor();
         page.once("dialog",async dialog=>dialog.accept());
         await page.getByRole("button",{name:"Habilitar vendas"}).click();
         await page.getByText("Contratação habilitada pelo Control.").waitFor();
         assert.deepEqual(requests.map(x=>x.action),["publish","availability"]);
        }
       }
       if(area==="cobrancas"){
        await page.getByText(/A apresentação de mensalidades, reconciliação/).waitFor();
        assert.equal(await page.getByRole("row",{name:/Paga/}).count(),0,"Não apresentar cobrança legada como conciliada");
       }
       assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,`Control ${area} ${width}px`);
       if(process.env.MOBILE_CONTROL_POLISH==="1"&&width<1280){
        if(area==="usuarios"||area==="seguranca"){
         const grid=page.locator(".account-registry .kd-metrics");await grid.waitFor();
         const sizes=await grid.evaluate(el=>({columns:getComputedStyle(el).gridTemplateColumns.split(/\s+/).length,heights:[...el.children].map(card=>card.getBoundingClientRect().height)}));
         assert.equal(sizes.columns,width<640?2:4);assert.ok(sizes.heights.every(h=>h<140),JSON.stringify(sizes));
        }
        if(area==="configuracoes"&&width<=1024){
         const list=page.locator("[data-vt-mobile-list]");await list.waitFor();
         const dimensions=await list.evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth,rows:[...el.querySelectorAll("tbody tr")].map(row=>{const box=row.getBoundingClientRect();return [...row.querySelectorAll("th,td,button")].every(child=>{const r=child.getBoundingClientRect();return r.left>=box.left-1&&r.right<=box.right+1;});})}));
         assert.ok(dimensions.scroll<=dimensions.width+1&&dimensions.rows.every(Boolean),JSON.stringify(dimensions));
        }
       }
       if(process.env.MOBILE_SHELL_CONTROL==="1"){
        const bottom=page.locator("[data-shell-bottom]");assert.equal(await bottom.isVisible(),width<1280);
        if(width<1280){assert.equal(await bottom.locator("[data-active=true]").count(),1);assert.equal(await bottom.locator("[data-shell-tab]").count(),5);}
       }
       if(expanded)await assertTailadmin(page,'.katalu-admin[data-kind="control"]',"Control "+area,width);
       if(expanded&&area==="uso"){
        for(const label of ["Clientes com maior uso","Lojas com mais imagens"]){
         await page.getByRole("table",{name:label,exact:true}).waitFor();
         await page.getByRole("navigation",{name:"Paginação: "+label,exact:true}).waitFor();
        }
        const names=await page.locator(".ctrl-pagination").evaluateAll(nodes=>nodes.map(el=>el.getAttribute("aria-label")));
        assert.equal(names.length,2);assert.equal(new Set(names).size,names.length);
       }
       if(expanded&&area==="componentes"){
        await page.waitForFunction(()=>{
         const swatches=[...document.querySelectorAll(".design-gallery-swatch")];
         return swatches.length===9&&swatches.every(el=>{
          const token=el.querySelector("code")?.textContent;
          return token&&el.querySelector("small")?.textContent===getComputedStyle(el).getPropertyValue(token).trim();
         });
        });
       }
       if(process.env.MIGUEL_SCREENSHOTS&&["resumo","usuarios","lojas","configuracoes","cobrancas","seguranca","auditoria"].includes(area)){
        fs.mkdirSync(process.env.MIGUEL_SCREENSHOTS,{recursive:true});
        await settleControlMetrics(page);
        await page.screenshot({path:path.join(process.env.MIGUEL_SCREENSHOTS,`control-${area}-${width}.png`),animations:"disabled",timeout:18000});
       }
       await page.addScriptTag({content:axe.source});
       const issues=await page.evaluate(async()=> (await axe.run(document.body,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(x=>({id:x.id,nodes:x.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})));
       recordViolations(width,"control-"+area+"-wcag",issues);
       if(expanded){
        await extraCapture(page,"control-"+area,width,true);
        if(area==="operacao"){
         await page.getByRole("combobox",{name:"Loja",exact:true}).selectOption(store.id);
         for(const label of ["Integrações da loja","Últimas cobranças","Notas de atendimento"])await page.getByRole("table",{name:label,exact:true}).waitFor();
         await extraCapture(page,"control-operacao-suporte-detalhe",width,true);
        }
        if(area==="uso"){
         await page.getByRole("button",{name:"Quantidade de imagens",exact:true}).click();
         await page.getByRole("table",{name:"Clientes com maior uso",exact:true}).waitFor();
         await extraCapture(page,"control-uso-ranking-imagens",width,true);
        }
        if(area==="componentes"){
         const selected=page.getByRole("group",{name:"Filtro de exemplo"}).getByRole("button",{name:"Ativos",exact:true});
         await selected.click();assert.equal(await selected.getAttribute("aria-pressed"),"true");
         await extraCapture(page,"control-componentes-selecionado",width,true);
         await page.getByRole("button",{name:"Abrir diálogo",exact:true}).click();
         const dialog=page.getByRole("dialog",{name:"Diálogo de demonstração",exact:true});await dialog.waitFor();
         await extraCapture(page,"control-componentes-dialogo",width,true);
         await dialog.getByRole("button",{name:"Cancelar",exact:true}).click();
         await dialog.waitFor({state:"hidden"});
        }
       }
       console.log(`${width}px: Control ${area} coletado`);
       });
      }
      if(process.env.MIGUEL_CORE_BEFORE!=="1"){
      await collectCase(width,"control-legado",async()=>{
      // Legacy AI URL must resolve to overview, and no AI entry may remain visible.
      await page.goto(base+"/control?secao=ia");
      await page.getByRole("heading",{name:"Visão geral",exact:true}).first().waitFor();
      const mobileToggle=page.getByRole("button",{name:"Menu",exact:true});
      const mobileNavigation=await mobileToggle.isVisible();
      if(mobileNavigation)await mobileToggle.click();
      const adminNav=page.getByRole("navigation",{name:"Áreas administrativas"});
      await adminNav.waitFor();
      assert.equal(await adminNav.getByRole("link",{name:"Gestão de IA",exact:true}).count(),0);
      if(mobileNavigation)await page.getByRole("button",{name:"Fechar menu"}).click();
      });}
      if(expanded){
       await collectCase(width,"control-loja-detalhe",async()=>{
       await page.goto(base+"/control?secao=lojas&loja=loja-exemplo");
       await page.getByRole("heading",{name:"Loja Exemplo",exact:true}).waitFor();
       await extraCapture(page,"control-loja-detalhe",width,true);
       });
       for(const [tab,heading] of [["Monitoramento","Monitoramento operacional"],["Conciliação","Fila de conciliação do Asaas"],["Armazenamento","Armazenamento R2"],["Backup e exportação","Backup e exportação"]]){
        await collectCase(width,"control-operacao-"+tab,async()=>{
        await page.goto(base+"/control?secao=operacao");
        await page.getByRole("heading",{name:"Diagnóstico e suporte",exact:true}).waitFor();
        const operations=page.getByRole("navigation",{name:"Áreas operacionais"});
        await operations.getByRole("button",{name:tab,exact:true}).click();
        await page.getByRole("heading",{name:heading,exact:true}).waitFor();
        if(tab==="Monitoramento")for(const label of ["Fluxos operacionais","Cotas de upload","Integrações e configuração"])await page.getByRole("table",{name:label,exact:true}).waitFor();
        if(tab==="Conciliação")await page.getByRole("table",{name:"Fila de conciliação",exact:true}).waitFor();
        if(tab==="Armazenamento"){
         await page.getByRole("button",{name:"Consultar R2",exact:true}).click();
         await page.getByRole("table",{name:"Inventário de armazenamento",exact:true}).waitFor();
        }
        if(tab==="Backup e exportação")await page.getByRole("button",{name:"Exportar diagnóstico JSON",exact:true}).waitFor();
        await extraCapture(page,"control-operacao-"+tab.replaceAll(" ","-"),width,true);
        });
       }
      }
      // A tela nunca deve usar status financeiro antigo como confirmação de pagamento.
      await collectCase(width,"control-metricas-legadas",async()=>{assert.equal(metricsReads,0,"Control visual não deve consultar control_metrics legado");});
      const readsBeforeLock=registryReads;
      await collectCase(width,"control-mfa",async()=>{
      locked=true;
      await page.goto(base+"/control");
      await page.getByRole("heading",{name:"Proteja o acesso ao Control"}).waitFor();
      await page.getByLabel("Código de seis números do aplicativo").fill("000000");
      await page.getByRole("button",{name:"Verificar e entrar no Control"}).click();
      await page.getByRole("alert").filter({hasText:/Código inválido/}).waitFor();
      assert.equal(unlockAttempts,1,"Falha MFA precisa ser comunicada ao usuário");
      assert.equal(registryReads,readsBeforeLock,"MFA inválido não consulta dados de outras lojas");
      if(process.env.MIGUEL_SCREENSHOTS)await page.screenshot({path:path.join(process.env.MIGUEL_SCREENSHOTS,`control-mfa-${width}.png`),animations:"disabled",timeout:15000});
      if(expanded){await assertTailadmin(page,".ca-access","MFA",width);await extraCapture(page,"control-mfa",width,true);}
      });
      await collectCase(width,"control-acesso-negado",async()=>{
      locked=false;admin=false;
      await page.goto(base+"/control");
      await page.getByRole("heading",{name:"Acesso reservado a administradores"}).waitFor();
      assert.equal(registryReads,readsBeforeLock,"Não admin não pode ler dados administrativos");
      if(expanded){await assertTailadmin(page,".ca-access","Acesso negado",width);await extraCapture(page,"control-acesso-negado",width,true);}
      if(process.env.MIGUEL_SCREENSHOTS)await page.screenshot({path:path.join(process.env.MIGUEL_SCREENSHOTS,`control-acesso-negado-${width}.png`),animations:"disabled",timeout:15000});
      });
      await page.close();
      });
      await collectCase(width,"control-login",async()=>{
      const guest=await browser.newPage({viewport:{width,height:900}});
      let rejected=0;
      await guest.route("https://vitrina-test.supabase.co/**",route=>{
       if(new URL(route.request().url()).pathname.endsWith("/token")){
        rejected++;return route.fulfill({status:400,json:{error_code:"invalid_credentials",msg:"Invalid login credentials"}});
       }
       return route.fulfill({json:{}});
      });
      await guest.goto(base+"/control");
      await guest.getByRole("heading",{name:"Entrar no Control",exact:true}).waitFor();
      await guest.getByLabel("E-mail administrativo",{exact:true}).fill("admin@example.test");
      await guest.getByLabel("Senha",{exact:true}).fill("invalid-demo-password");
      await guest.getByRole("button",{name:"Entrar no Control",exact:true}).click();
      await guest.getByRole("alert").filter({hasText:"Confira suas credenciais"}).waitFor();
      assert.equal(rejected,1,"Senha inválida não cria sessão administrativa");
      if(expanded){await assertTailadmin(guest,".ca-access","Login Control",width);await extraCapture(guest,"control-login",width,true);}
      assert.equal(await guest.evaluate(()=>document.documentElement.scrollWidth),width);
      await guest.close();
      });
      for(const context of browser.contexts())await context.close();
    }
    assert.deepEqual(failures,[],"Todas as verificações do Control são obrigatórias");
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>server.kill());
