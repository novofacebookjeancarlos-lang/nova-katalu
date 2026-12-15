const {chromium}=require("playwright");
const axe=require("axe-core");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const fs=require("node:fs");
const path=require("node:path");
const base="http://127.0.0.1:4199";
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev",
  "--host","127.0.0.1","--port","4199","--strictPort"],{
  env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"inherit",
});
async function start(){
 for(let i=0;i<100;i++){
  if(await fetch(base).then(r=>r.ok,()=>false))return;
  if(server.exitCode!==null)break;
  await new Promise(r=>setTimeout(r,220));
 }
 throw Error("Servidor Vite de testes não iniciou");
}
async function audit(page,width,stage){
 const overflow=await page.evaluate(()=>({
  scroll:document.documentElement.scrollWidth,viewport:window.innerWidth,
  offenders:[...document.querySelectorAll("body *")].map(el=>{
   const rect=el.getBoundingClientRect();
   return {tag:el.tagName,cl:String(el.className).slice(0,80),right:Math.round(rect.right)};
  }).filter(x=>x.right>window.innerWidth+1).slice(0,12),
 }));
 if(overflow.scroll!==width)console.log("merchant UI overflow",width,stage,JSON.stringify(overflow));
 assert.equal(overflow.scroll,width,stage+" horizontal overflow");
 await page.addScriptTag({content:axe.source});
 const violations=await page.evaluate(async()=> (await axe.run(document,{
  runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}
 })).violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})));
 assert.deepEqual(violations,[],"merchant "+stage+" accessibility");
 const folder=process.env.UI_SCREENSHOTS;
 if(folder){fs.mkdirSync(folder,{recursive:true});await page.screenshot({path:path.join(folder,stage+"-"+width+".png"),fullPage:true});}
}
(async()=>{
 await start();
 const browser=await chromium.launch();
 try{
  for(const width of [390,768,1440,1920]){
   const page=await browser.newPage({viewport:{width,height:1000},reducedMotion:"reduce"});
   await page.route(url=>url.pathname==="/__merchant_commerce_test",route=>route.fulfill({
    contentType:"text/html",
    body:`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Katáluu — Frete e estoque de teste</title></head><body>
      <script type="module">
      import RefreshRuntime from "/@react-refresh";
      RefreshRuntime.injectIntoGlobalHook(window);
      window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;
      window.__vite_plugin_react_preamble_installed__=true;
      const mod=await import("/tests/fixtures/merchant-commerce-harness.tsx");
      mod.mountMerchantCommerceHarness();
      </script></body></html>`,
   }));
   await page.goto(base+"/__merchant_commerce_test");
   await page.getByRole("heading",{name:"Como finalizar os pedidos",exact:true}).waitFor();
   const mode=page.getByRole("group",{name:"Modo do checkout",exact:true});
   const paymentOnly=mode.getByRole("radio",{name:/^Só pagamento/});
   const paymentShipping=mode.getByRole("radio",{name:/^Pagamento e frete/});
   const whatsappMode=mode.getByRole("radio",{name:/^Finalizar pelo WhatsApp/});
   const saveMode=page.getByRole("button",{name:"Salvar modo do checkout",exact:true});
   await whatsappMode.check();
   await saveMode.click();
   await page.getByText("Modo do checkout salvo.",{exact:true}).waitFor();
   await page.getByRole("heading",{name:"Pedidos pelo WhatsApp",exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>window.__commerceHarness.deliveryMode),"whatsapp");
   assert.equal(await page.getByRole("heading",{name:"Origem dos pedidos",exact:true}).count(),0);
   await audit(page,width,"frete-whatsapp");
   await paymentOnly.check();
   await saveMode.click();
   await page.getByText("Modo do checkout salvo.",{exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>window.__commerceHarness.deliveryMode),"payment_only");
   await paymentShipping.check();
   await saveMode.click();
   await page.getByText("Modo do checkout salvo.",{exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>window.__commerceHarness.deliveryMode),"payment_and_shipping");
   assert.equal(await saveMode.isDisabled(),true);
   await page.getByRole("heading",{name:"Origem dos pedidos",exact:true}).waitFor();
   await audit(page,width,"frete");
   await page.getByLabel("CEP de onde os pedidos serão enviados").fill("74000000");
   const before=await page.evaluate(()=>window.__commerceHarness.savedCount);
   await page.getByRole("button",{name:"Salvar opções de entrega"}).click();
   await page.getByText("Entrega e retirada salvas e ativadas na loja.").waitFor();
   assert.equal(await page.evaluate(()=>window.__commerceHarness.savedCount),before+1);
   if(width<=560){
     const notice=page.locator(".kt-notice").last();
     const nav=page.locator(".commerce-harness-nav");
     const [noticeRect,navRect]=await Promise.all([notice.boundingBox(),nav.boundingBox()]);
     assert.ok(noticeRect&&navRect&&noticeRect.y>=navRect.y+navRect.height,
       "Mobile notification must not cover navigation");
   }
   await page.getByRole("button",{name:"Fechar notificação"}).click();
   await page.getByRole("button",{name:"Estoque",exact:true}).click();
   await page.getByRole("heading",{name:"Saldos por variação"}).waitFor();
   if(width<=610){
     assert.equal(await page.locator(".vt-stock-mobile-list:not(.vt-stock-history-cards)").isVisible(),true,
       "Inventário mobile deve ter cartões dedicados, não tabela de desktop encolhida.");
     assert.equal(await page.locator(".vt-stock .vt-stock-desktop-table").first().isVisible(),false);
     await page.getByText("Saldo atual").waitFor();
   }else{
     assert.equal(await page.locator(".vt-stock .vt-stock-desktop-table").first().isVisible(),true);
   }
   await audit(page,width,"estoque");
   await page.getByRole("button",{name:"Registrar movimentação"}).click();
   const drawer=page.getByRole("dialog",{name:"Movimentar estoque"});
   await drawer.waitFor();
   await drawer.getByLabel("Produto e variação").selectOption("40000000-0000-4000-8000-000000000001");
   await drawer.getByLabel("Quantidade").fill("2");
   await drawer.getByLabel("Motivo").fill("Reposição de teste");
   await drawer.getByRole("button",{name:"Registrar movimentação"}).click();
   await drawer.waitFor({state:"hidden"});
   assert.equal(await page.evaluate(()=>window.__commerceHarness.stock),7);
   if(width<=610){
     await page.locator(".vt-stock-mobile-meta strong").getByText("7 un.").waitFor();
   }else{
     await page.locator(".vt-stock-desktop-table").first().getByRole("cell",{name:"7 un."}).waitFor();
   }
   if(width<=610){
     assert.equal(await page.locator(".vt-stock-history-cards").isVisible(),true);
     await page.getByText("Saldo após").waitFor();
     await page.getByText("Motivo: Reposição de teste").waitFor();
   }
   await audit(page,width,"estoque-movimentado");
   await page.getByRole("button",{name:"Integrações"}).click();
   await page.getByRole("heading",{name:"Integrações"}).waitFor();
   assert.equal(await page.locator(".commerce-harness-nav button[aria-current=page]").innerText(),"Integrações");
   const refreshConnection=page.getByRole("button",{name:"Atualizar status"});
   await page.locator(".merchant-connections-toolbar").getByText("Status atualizado").waitFor();
   await refreshConnection.focus();
   await refreshConnection.press("Enter");
   await page.locator(".merchant-connections-toolbar").getByText("Status atualizado").waitFor();
   assert.equal(await refreshConnection.evaluate(node=>node===document.activeElement),true,
     "Integration refresh must preserve keyboard focus while loading and after completion");
   await page.keyboard.press("Tab");
   assert.equal(await page.getByRole("button",{name:"Conectar",exact:true}).first().evaluate(node=>node===document.activeElement),true,
     "Keyboard navigation must reach integration action after refresh");
   const logosReady=await page.locator(".merchant-provider-brand img").evaluateAll(
     images=>images.length===2&&images.every(img=>img.complete&&img.naturalWidth>0));
   assert.equal(logosReady,true,"Brand assets must load locally and without network requests");
   await audit(page,width,"integracoes");

   // Connected fixture validates the alternate state and simulated access check.
   await page.route("**/api/integrations/start",async route=>{
     await new Promise(resolve=>setTimeout(resolve,700));
     await route.fulfill({status:200,json:{connected:true,environment:"sandbox",checkedAt:new Date().toISOString()}});
   });
   await page.goto(base+"/__merchant_commerce_test?integrations=connected");
   await page.getByRole("button",{name:"Integrações"}).click();
   await page.locator(".merchant-connections-toolbar").getByText("Status atualizado").waitFor();
   await page.getByText("Conta conectada").waitFor();
   const connectedCard=page.locator(".merchant-connection").filter({hasText:"Mercado Pago"});
   const checkButton=connectedCard.getByRole("button",{name:"Testar conexão"});
   await checkButton.focus();
   await checkButton.press("Enter");
   const busyButton=connectedCard.getByRole("button",{name:"Verificando…"});
   await busyButton.waitFor();
   assert.equal(await busyButton.isDisabled(),true,"Busy connection check must reject duplicate activation");
   assert.equal(await busyButton.evaluate(button=>button===document.activeElement),true,
     "Connection check must preserve visible keyboard focus while busy");
   await audit(page,width,"integracoes-loading");
   await page.getByText("Mercado Pago: acesso verificado sem gerar pagamentos ou fretes.").waitFor();
   await connectedCard.getByText("Acesso verificado").waitFor();
   assert.equal(await page.locator(".merchant-provider-brand img").evaluateAll(
     images=>images.length===2&&images.every(img=>img.complete&&img.naturalWidth>0)),true);
   await audit(page,width,"integracoes-conectada");
   await page.close();
   console.log(width+"px: frete, estoque e integrações com foco de teclado — WCAG simulados.");
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>server.kill());
