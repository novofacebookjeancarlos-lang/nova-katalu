const {chromium}=require("playwright");
const axe=require("axe-core");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const {mkdir}=require("node:fs/promises");
const path=require("node:path");
const port=process.env.UPGRADE_PORT||"4198",base="http://127.0.0.1:"+port;
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port",port,"--strictPort"],{env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"ignore"});
(async()=>{
 for(let i=0;i<60;i++){if(await fetch(base).then(r=>r.ok,()=>false))break;if(server.exitCode!==null||i===59)throw Error("Servidor indisponível");await new Promise(r=>setTimeout(r,250));}
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
 try{
  for(const width of [390,768,1440,1920]){
   const page=await browser.newPage({viewport:{width,height:950},reducedMotion:"reduce"});
   let calls=0,domainActive=false,erpActive=false,blingConnected=false,downloads=0,domainStage=0;
   const shop={id:"demo-shop",slug:"demo-shop",draft:{name:"Loja exemplo"},onboarding_step:7,sales_mode:"storefront"};
   await page.addInitScript(()=>localStorage.setItem("sb-vitrina-test-auth-token",JSON.stringify({access_token:"test-token",token_type:"bearer",refresh_token:"test",expires_at:Math.floor(Date.now()/1000)+3600,user:{id:"demo-user",aud:"authenticated",email:"demo@example.test"}})));
   await page.route("https://vitrina-test.supabase.co/**",route=>{
    const key=new URL(route.request().url()).pathname.split("/").at(-1);
    if(key==="control_account_allowed")return route.fulfill({json:true});
    return route.fulfill({json:({stores:[shop],subscriptions:[{store_id:shop.id,status:"active",paid_until:"2099-01-01"}],merchant_paid_access:true})[key]??[]});
   });
   
   await page.route(base+"/api/billing/account?**",async route=>{
    const params=new URL(route.request().url()).searchParams;
    if(params.get("erp_export")==="1"){downloads++;const body=route.request().postDataJSON();assert.equal(body.kind,"orders");assert.equal(body.includePeople,false);return route.fulfill({status:200,contentType:"text/csv",body:"Pedido;Total\n123;10,00"});}
    if(params.get("accountant")==="1")return route.fulfill({json:{available:false,settings:null,reports:[]}});
    if(params.get("bling")==="1"){
     if(route.request().method()==="POST"){
      assert.equal(route.request().postDataJSON().op,"preview");
      return route.fulfill({json:{preview:"fixture",page:1,hasMore:false,items:[{id:"1",name:"Produto do Bling",sku:"SKU-1",priceCents:1520,eligible:true}]}});
     }
     return route.fulfill({json:{allowed:blingConnected,connection:blingConnected?"connected":"disconnected",syncAvailable:blingConnected,sync:{enabled:false,contact:null}}});
    }
    if(params.get("domain")==="1"){
     if(route.request().method()==="POST")domainStage++;
     const hostname="www.loja-exemplo.com.br";
     return route.fulfill({json:{available:true,allowed:true,target:"dominios.kataluu.com.br",domain:domainStage?{
      hostname,hostnameStatus:domainStage>=2?"active":"pending",sslStatus:domainStage>=3?"active":"pending",
      dnsReady:domainStage>=2,details:{certificates:domainStage>=2?[{name:"_acme-challenge."+hostname,value:"txt-1"},{name:"_acme-challenge."+hostname,value:"txt-2"}]:[]}
     }:null}});
    }
    assert.equal(params.get("upgrades"),"1");
    assert.equal(route.request().headers().authorization,"Bearer test-token");
    if(route.request().method()==="POST"){
      calls++;const body=route.request().postDataJSON();
      assert.equal(body.kind,"domain");assert.equal(body.action,"contract");assert.equal(body.expectedMonthlyCents,499);
      domainActive=true;return route.fulfill({json:{pix:null}});
    }
    return route.fulfill({json:{sandbox:true,upgrades:["domain","bulk_ai","google_feed","erp_export"].map(kind=>({kind,name:kind,monthlyCents:kind==="domain"?499:null,status:kind==="domain"&&domainActive?"active":null,allowed:(kind==="domain"&&domainActive)||(kind==="erp_export"&&erpActive),paidUntil:domainActive?"2099-01-01":null,renewalDue:null,graceUntil:null,cancelAtPeriodEnd:false,canContract:kind==="domain"&&!domainActive,canInvoice:false,canCancel:false,cancellationPending:false}))}});
   });
   await page.goto(base+"/painel?secao=upgrades");
   const market=page.locator(".upgrade-market");
   await market.getByRole("heading",{name:"Google Shopping",exact:true}).waitFor();
   assert.equal(await market.locator(".upgrade-card").count(),4);
   await page.waitForFunction(()=>Array.from(document.querySelectorAll(".upgrade-mark img")).every(img=>img.complete&&img.naturalWidth>0));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
   const bounds=await market.locator(".upgrade-card").evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}}));
   if(width>=1440){assert.equal(Math.round(bounds[0].y),Math.round(bounds[1].y));assert.ok(bounds[1].x>bounds[0].x);}
   if(width===390)assert.ok(bounds[1].y>bounds[0].y);
   assert.ok(await market.locator(".upgrade-card").evaluateAll(cards=>cards.every(c=>c.scrollWidth<=c.clientWidth+2)));
   await page.addScriptTag({content:axe.source});assert.deepEqual(await page.evaluate(async()=> (await axe.run(".upgrade-market")).violations.map(x=>({id:x.id,targets:x.nodes.map(n=>n.target)}))),[]);
   const dir=process.env.UPGRADE_SCREENSHOTS;if(dir){await mkdir(dir,{recursive:true});await page.screenshot({path:path.join(dir,"upgrade-market-"+width+".png"),animations:"disabled"});}
   await market.getByRole("button",{name:/Meus upgrades/}).click();await market.getByText("Nenhum upgrade contratado ou liberado").waitFor();
   await market.getByRole("button",{name:"Ver todos",exact:true}).click();
   await market.getByRole("searchbox",{name:"Buscar upgrade"}).fill("contador");
   assert.equal(await market.locator(".upgrade-card").count(),1);
   await market.getByRole("link",{name:"Ver detalhes: ERP e Contador"}).click();
   await market.getByRole("heading",{name:"ERP e Contador",exact:true}).waitFor();
   await market.getByText("Contratação ainda indisponível").waitFor();assert.equal(await market.getByRole("button",{name:"Ativar upgrade",exact:true}).count(),0);assert.equal(calls,0);
   if(dir)await page.screenshot({path:path.join(dir,"upgrade-erp-"+width+".png"),animations:"disabled"});
   await market.getByRole("link",{name:/Voltar para todos/}).click();
   await market.getByRole("searchbox",{name:"Buscar upgrade"}).fill("");
   await market.getByRole("link",{name:"Ativar upgrade: Domínio próprio"}).click();
   await market.getByRole("checkbox",{name:/Confirmo a contratação mensal/}).waitFor();
   const activate=market.getByRole("button",{name:"Ativar upgrade",exact:true});assert.equal(await activate.isDisabled(),true);
   await market.getByRole("checkbox",{name:/Confirmo a contratação mensal/}).check();await activate.click();
   await market.getByRole("heading",{name:"Conectar domínio"}).waitFor();assert.equal(calls,1);
   await market.getByRole("textbox",{name:"Endereço da vitrine"}).fill("www.loja-exemplo.com.br");
   await market.getByRole("button",{name:"Mostrar registros DNS"}).click();
   await market.getByText("Comece pelo CNAME",{exact:true}).waitFor();
   const dnsCheck=market.getByRole("button",{name:"Verificar DNS e HTTPS"});
   await dnsCheck.click();
   await market.getByText("Agora publique os TXT para ativar o HTTPS",{exact:true}).waitFor();
   assert.equal(await market.getByRole("button",{name:"Copiar nome _acme-challenge.www",exact:true}).count(),2);
   await market.getByRole("button",{name:"Copiar valor txt-2",exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
   assert.deepEqual(await page.evaluate(async()=> (await axe.run('.integration-workspace[aria-label="Conectar domínio"]')).violations.map(x=>x.id)),[]);
   if(dir)await page.screenshot({path:path.join(dir,"upgrade-domain-"+width+".png"),animations:"disabled"});
   await dnsCheck.click();
   await market.getByRole("link",{name:"Abrir vitrine",exact:true}).waitFor();
   await market.getByRole("link",{name:/Voltar para todos/}).click();
   await market.getByRole("button",{name:/Meus upgrades/}).click();
   await market.getByRole("link",{name:"Gerenciar: Domínio próprio"}).waitFor();assert.equal(await market.locator(".upgrade-card").count(),1);
   await page.goto(base+"/painel?secao=erp-contador");await market.getByRole("heading",{name:"ERP e Contador",exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
   erpActive=true;await market.getByRole("button",{name:"Atualizar situação",exact:true}).click();
   await market.getByRole("heading",{name:"Exportar relatórios"}).waitFor();
   if(dir)await page.screenshot({path:path.join(dir,"upgrade-erp-active-"+width+".png"),animations:"disabled"});
   await market.getByRole("button",{name:"Gerar arquivo",exact:true}).click();await market.getByText("Arquivo gerado.",{exact:true}).waitFor();assert.equal(downloads,1);
   await market.getByRole("button",{name:"Contador",exact:true}).click();await market.getByRole("heading",{name:"Relatório mensal para o contador"}).waitFor();
   await market.getByRole("button",{name:"Bling",exact:true}).click();await market.getByRole("heading",{name:"Conectar ao Bling",exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
   blingConnected=true;
   await page.goto(base+"/painel?secao=upgrades&upgrade=erp_export&bling=connected");
   await market.getByRole("status").filter({hasText:"Conta Bling conectada."}).waitFor();
   assert.equal(await market.getByRole("button",{name:"Bling",exact:true}).getAttribute("aria-pressed"),"true");
   await market.getByRole("button",{name:"Consultar produtos",exact:true}).click();
   await market.getByText("Produto do Bling",{exact:true}).waitFor();
   await market.getByRole("checkbox",{name:/Produto do Bling/}).check();
   assert.ok(await market.getByRole("button",{name:"Importar como rascunho"}).isEnabled());
   await market.getByRole("heading",{name:"Sincronização automática"}).waitFor();
   await page.addScriptTag({content:axe.source});
   assert.deepEqual(await page.evaluate(async()=> (await axe.run('.integration-workspace[aria-label="Integração Bling"]')).violations.map(x=>x.id)),[]);
   if(dir)await page.screenshot({path:path.join(dir,"upgrade-bling-"+width+".png"),animations:"disabled"});
   blingConnected=false;
   await page.goto(base+"/painel?secao=upgrades&upgrade=erp_export&bling=error");
   await market.getByRole("alert").filter({hasText:"A autorização do Bling não foi concluída."}).waitFor();
   await page.close();console.log("Upgrades:",width,"px aprovados");
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.kill());
