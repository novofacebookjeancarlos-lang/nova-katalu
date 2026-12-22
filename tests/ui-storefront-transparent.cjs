const checkoutFailures=[];
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const axe=require("axe-core");
const fs=require("node:fs");
const path=require("node:path");
const {spawn}=require("node:child_process");
const base="http://127.0.0.1:4198";
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4198","--strictPort"],{env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"inherit"});
(async()=>{
 for(let i=0;i<120;i++){if(await fetch(base).then(r=>r.ok,()=>false))break;if(i===119||server.exitCode!==null)throw Error("Servidor indisponível");await new Promise(r=>setTimeout(r,250));}
 const browser=await chromium.launch();
 try{
 for(const width of (process.env.EVA_VIEWPORTS ? process.env.EVA_VIEWPORTS.split(',').map(Number).filter(w=>[375,390,768,1280,1440,1920].includes(w)) : [390,768,1440,1920]))for(const layout of (process.env.F02_LAYOUTS==="premium"?["premium-masculino"]:process.env.F02_LAYOUTS==="all"?["classico","colecoes","vitrine2"]:["classico"]))for(const method of ["pix","card"]){
  const page=await browser.newPage({viewport:{width,height:1000},reducedMotion:"reduce"});
  let created=false,posts=0,polls=0;
  const manualDelivery=process.env.CHECKOUT_MANUAL_DELIVERY==="1";
  const premiumShipping=layout==="premium-masculino"&&!manualDelivery;
  const totalCents=premiumShipping?130:100;
  page.on("pageerror",e=>console.error("browser error:",e.message));
  page.on("requestfailed",r=>{if(r.url().includes("/api/storefront/"))console.log("request failed",r.method(),r.url(),r.failure());});
  await page.route("https://sdk.mercadopago.com/js/v2",route=>route.fulfill({contentType:"application/javascript",body:`window.MercadoPago=class{bricks(){return{create:async(kind,id,settings)=>{const root=document.getElementById(id);if(kind==="cardPayment"){const b=document.createElement("button");b.textContent="Pagar cartão de teste";b.onclick=()=>settings.callbacks.onSubmit({token:"test_token_123456",payment_method_id:"visa",installments:1,payer:{identification:{type:"CPF",number:"12345678901"}}});root.append(b);}else{root.textContent="Autenticação de teste";}settings.callbacks.onReady();return{unmount(){root.replaceChildren();}};}}}}`}));
  await page.route("**/api/storefront/quote",route=>{
   if(premiumShipping){
    const body=route.request().postDataJSON();
    assert.equal(body.coupon,"PREMIUM10");assert.equal(body.destinationCep,"74000000");
    assert.equal(body.basket[0].quantity,1);assert.equal(body.basket[0].variant_id,"40000000-0000-4000-8000-000000000001");
   }
   return route.fulfill({json:{productTotalCents:100,maxInstallments:3,quotes:[{id:"60000000-0000-4000-8000-000000000001",service:premiumShipping?"Envio de teste":manualDelivery?"Entrega a combinar com a loja":"Retirar na loja",priceCents:premiumShipping?50:0,kind:premiumShipping?"melhorenvio":manualDelivery?"manual_delivery":"pickup",expiresAt:new Date(Date.now()+600000).toISOString(),discountCents:premiumShipping?20:0}]}})
  });
  await page.route(url=>url.pathname==="/api/storefront/checkout",async route=>{
   const req=route.request();
   if(req.method()==="POST"){
    posts++;const body=req.postDataJSON();
    assert.equal(body.basket[0].quantity,1);assert.equal(body.transaction_amount,undefined);
    assert.equal(Boolean(body.deliveryAddress),manualDelivery||premiumShipping);
    if(premiumShipping){assert.equal(body.coupon,"PREMIUM10");assert.equal(body.quoteId,"60000000-0000-4000-8000-000000000001");assert.equal(body.basket[0].variant_id,"40000000-0000-4000-8000-000000000001");}
    if(manualDelivery||premiumShipping)assert.equal(body.deliveryAddress.postalCode,"74000000");
    assert.equal(method==="pix",!!body.pixDocument);assert.equal(method==="card",!!body.card);
    if(method==="card"){assert.equal(body.card.token,"test_token_123456");assert.equal(body.card.installments,1);}
    created=true;
    return route.fulfill({json:method==="pix"?{orderId:"a1100000-0000-4000-8000-000000000001",totalCents,pix:{paymentId:"123",qrCode:"000201123456789012345678",qrCodeBase64:"iVBORw0KGgoAAA==",expiresAt:new Date(Date.now()+600000).toISOString()}}:{orderId:"a1100000-0000-4000-8000-000000000001",totalCents,method:"card",status:"pending",publicKey:"TEST-0123456789abcdef",challenge:{paymentId:"123",externalResourceURL:"https://example.test/challenge",creq:"YWJj"}}});
   }
   polls++;assert.ok(await req.headerValue("x-checkout-key"));console.log(width,method,"poll",polls,"created",created);
   return route.fulfill({json:{orderId:"a1100000-0000-4000-8000-000000000001",totalCents,method,status:created?"paid":"preparing"}});
  });
  // Serve a standalone document; do not replace the body of the SSR application.
  await page.route(url=>url.pathname==="/__checkout_test",route=>route.fulfill({contentType:"text/html",body:`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Katáluu — Compra simulada</title></head><body><script type="module">
    import RefreshRuntime from "/@react-refresh";
    RefreshRuntime.injectIntoGlobalHook(window);
    window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;
    window.__vite_plugin_react_preamble_installed__=true;
    const mod=await import("/tests/fixtures/storefront-checkout-harness.tsx");
    mod.mountCheckoutHarness();
  </script></body></html>`}));
  await page.goto(base+"/__checkout_test?layout="+layout+(manualDelivery?"&manualDelivery=1":""));
  await page.getByLabel("Seu nome").fill("Comprador Teste");
  const overflow=await page.evaluate(()=>{
    const viewport=window.innerWidth;
    return {documentWidth:document.documentElement.scrollWidth,
      nodes:[...document.querySelectorAll("body *")].map(el=>{
        const box=el.getBoundingClientRect();
        return {tag:el.tagName,cls:String(el.className).slice(0,90),x:Math.round(box.x),
          right:Math.round(box.right),width:Math.round(box.width)};
      }).filter(x=>x.right>viewport+1||x.x<-1).slice(0,15)};
  });
  if(process.env.UI_SCREENSHOTS){
    fs.mkdirSync(process.env.UI_SCREENSHOTS,{recursive:true});
    await page.screenshot({path:path.join(process.env.UI_SCREENSHOTS,layout+"-"+method+"-checkout-"+width+".png"),fullPage:true});
  }
  if(overflow.documentWidth!==width)console.log("Checkout overflow evidence",width,method,JSON.stringify(overflow));
  assert.equal(overflow.documentWidth,width,"Checkout com rolagem horizontal indevida.");
  await page.addScriptTag({content:axe.source});
  const violations=await page.evaluate(async()=> (await axe.run(document,{
    runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}
  })).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})));
  const audit={width,layout,method,violations};console.log("CHECKOUT_AXE",JSON.stringify(audit));if(violations.length)checkoutFailures.push(audit);
  if(process.env.UI_SCREENSHOTS){
    fs.mkdirSync(process.env.UI_SCREENSHOTS,{recursive:true});
    await page.screenshot({path:path.join(process.env.UI_SCREENSHOTS,layout+"-"+method+"-checkout-"+width+".png"),fullPage:true});
  }
  await page.getByLabel("E-mail para acompanhar seu pedido").fill("buyer@example.test");
  await page.getByLabel("Telefone do comprador").fill("11999999999");
  if(manualDelivery){
   await page.getByRole("button",{name:"Ver opções de recebimento"}).click();
   await page.getByText(/O pagamento de agora cobre apenas/).waitFor();
   for(const [label,value] of [["CEP de entrega","74000000"],["Rua ou avenida","Rua Teste"],["Número","10"],["Bairro","Centro"],["Cidade","Goiânia"],["UF","GO"]])
    await page.getByLabel(label,{exact:true}).fill(value);
  }else{
   await page.getByLabel("CEP de entrega").fill("74000000");
   if(premiumShipping)await page.getByLabel("Cupom de desconto (opcional)").fill("PREMIUM10");
   await page.getByRole("button",{name:"Calcular frete"}).click();
   if(premiumShipping){
    await page.getByText("Total com frete",{exact:true}).waitFor();
    await page.getByText("Desconto",{exact:true}).waitFor();
    for(const [label,value] of [["Rua ou avenida","Rua Teste"],["Número","10"],["Bairro","Centro"],["Cidade","Goiânia"],["UF","GO"]])
     await page.getByLabel(label,{exact:true}).fill(value);
   }
  }
  if(method==="pix"){
   await page.getByLabel("Número do CPF").fill("12345678901");
   await page.getByRole("button",{name:"Gerar Pix"}).click();
   await page.getByAltText("QR Code Pix do seu pedido").waitFor();
  }else{
   await page.getByLabel(/Cartão.*Na própria loja/).check();
   await page.getByRole("button",{name:"Pagar cartão de teste"}).click();
   await page.getByText("Autenticação de teste").waitFor();
  }
  try{await page.getByRole("heading",{name:"Pagamento confirmado!"}).waitFor({timeout:45000});}catch(error){console.error("checkout state",width,method,{posts,polls},await page.locator("body").innerText());throw error;}
  if(process.env.UI_SCREENSHOTS){
    await page.screenshot({path:path.join(process.env.UI_SCREENSHOTS,layout+"-"+method+"-confirmacao-"+width+".png"),fullPage:true});
  }
  await page.getByRole("button",{name:"Continuar comprando"}).click();
  await page.getByRole("heading",{name:"Compra concluída"}).waitFor();
  assert.equal(posts,1);assert.equal(new URL(page.url()).origin,base);
  console.log(width+"px "+method+": checkout, confirmação e retorno sem redirecionamento (mock).");
  await page.close();
 }
  assert.deepEqual(checkoutFailures,[],"Acessibilidade no checkout real renderizado.");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.kill());
