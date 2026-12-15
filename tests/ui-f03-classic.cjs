const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const fs=require("node:fs"),path=require("node:path");
const origin="http://127.0.0.1:4299",out=process.env.F03_OUTPUT||"artifacts/f03";
const widths=[375,390,768,1280,1440,1920],records=[];
fs.mkdirSync(out,{recursive:true});
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4299","--strictPort"],{env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"inherit"});
const save=()=>fs.writeFileSync(path.join(out,"personalization.json"),JSON.stringify(records,null,2));
const ready=async()=>{for(let n=0;n<160;n++){if(await fetch(origin).then(r=>r.ok,()=>false))return;if(server.exitCode!==null)break;await new Promise(r=>setTimeout(r,250));}throw Error("Vite indisponível")};
async function pageFor(browser,width){
 const p=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
 await p.route(url=>url.origin!==origin,r=>r.request().url().startsWith("https://vitrina-test.supabase.co/")?r.fulfill({json:[]}):r.abort());
 await p.route(url=>url.pathname==="/__f03_preview",r=>r.fulfill({contentType:"text/html",body:'<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Prova F03</title></head><body><div id="root"></div><script type="module">import RefreshRuntime from "/@react-refresh";RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;await import("/tests/fixtures/f03-preview-harness.tsx");</script></body></html>'}));
 return p;
}
const store=p=>p.locator('[data-storefront="classico"]');
async function goto(p,url){
 for(let n=0;n<3;n++){try{await p.goto(origin+url,{waitUntil:"domcontentloaded"});return}catch(e){if(!/interrupted by another navigation|net::ERR_ABORTED/.test(String(e))||n===2)throw e;await p.waitForLoadState("domcontentloaded").catch(()=>{})}}
}
async function visible(p){await store(p).locator(".virtual-product").first().waitFor();await store(p).getByRole("button",{name:/Abrir carrinho,/}).waitFor()}
async function capture(p,width,mode,stage,viewport=width){
 const g=await p.evaluate(()=>{const el=document.querySelector('[data-storefront="classico"]'),r=el.getBoundingClientRect();return {width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,storeWidth:r.width,storeScroll:el.scrollWidth,storeClient:el.clientWidth,theme:getComputedStyle(el).backgroundColor}});
 assert.equal(g.scrollWidth,viewport,mode+" "+stage+" document overflow");assert.ok(g.storeScroll<=g.storeClient+1,mode+" "+stage+" store overflow");
 await p.evaluate(()=>{for(const img of document.images){const r=img.getBoundingClientRect();if(r.width&&r.height&&r.top<innerHeight&&r.bottom>0)img.loading="eager"}});
 await p.waitForFunction(()=>document.fonts.status==="loaded"&&[...document.images].filter(img=>{const r=img.getBoundingClientRect();return r.width&&r.height&&r.top<innerHeight&&r.bottom>0}).every(img=>img.complete),null,{timeout:15000});
 await p.screenshot({path:path.join(out,mode+"-"+stage+"-"+width+".png"),animations:"disabled"});
 records.push({mode,width,stage,...g});save();
}
async function preview(p,width,mode){
 await goto(p,"/__f03_preview?mode="+mode);await visible(p);
 const s=store(p);assert.equal(await s.locator(".virtual-departments h2").innerText(),"Departamentos personalizados");
 assert.equal(await s.locator(".virtual-product-heading").innerText(),"Produtos personalizados");
 assert.equal(await s.locator(".virtual-notice").innerText(),"Mensagem configurada pelo lojista");
 const colors=await s.evaluate(e=>({bg:getComputedStyle(e).backgroundColor,body:getComputedStyle(e).fontFamily,primary:getComputedStyle(e).getPropertyValue("--shop-primary").trim()}));
 assert.equal(colors.bg,mode==="escuro"?"rgb(19, 23, 34)":"rgb(255, 247, 238)");
 assert.equal(colors.primary,mode==="escuro"?"#83bdf8":"#b23b16");
 assert.match(colors.body,mode==="esporte"?/Barlow Condensed/:/Libre Baskerville/);
 const logo=s.locator(".virtual-brand img");assert.ok(await logo.evaluate(async e=>{await e.decode();return e.naturalWidth>0}));
 assert.equal(await s.locator(".classic-section-banner").count(),2);
 const banner=s.locator(".virtual-hero img");const first=await banner.getAttribute("src");
 await s.getByRole("button",{name:"Próximo banner",exact:true}).click();assert.notEqual(await banner.getAttribute("src"),first);
 await s.getByRole("button",{name:"Banner anterior",exact:true}).click();assert.equal(await banner.getAttribute("src"),first);
 await capture(p,width,mode,"home");
 await s.locator(".virtual-product-photo").first().click();await s.locator("[data-store-detail]").waitFor();
 await p.evaluate(()=>scrollTo(0,0));await capture(p,width,mode,"produto");
 await s.locator(".classic-detail-buy").click();const dialog=p.locator('[data-layout-bag="classico"] dialog[open]');
 await dialog.locator(".vs-bag-items li").first().waitFor();
 const box=await dialog.boundingBox();assert.ok(box&&box.x>=-1&&box.x+box.width<=width+1);
 const bagColor=await dialog.evaluate(e=>getComputedStyle(e).backgroundColor);
 assert.equal(bagColor,mode==="escuro"?"rgb(33, 41, 56)":"rgb(255, 255, 255)");
 await capture(p,width,mode,"carrinho");
 const plus=dialog.getByRole("button",{name:/Aumentar quantidade de /}).first();if(await plus.isEnabled()){await plus.click();assert.equal(await dialog.locator(".vs-bag-stepper span").first().innerText(),"2")}
 await dialog.getByRole("button",{name:/Remover .* da sacola/}).first().click();await dialog.getByText("Sua sacola está vazia").waitFor();await dialog.getByRole("button",{name:"Fechar sacola"}).click();
}
async function publicControls(p,width){
 await goto(p,"/loja/~classico");await visible(p);const s=store(p);
 const nav=s.getByRole("navigation",{name:"Navegação principal"});
 await nav.locator("summary").click();
 await nav.locator("details").getByRole("button",{name:"Casa e mesa",exact:true}).click();
 await s.getByRole("heading",{name:"Casa e mesa",exact:true}).waitFor();
 assert.deepEqual([...new Set(await s.locator(".classic-product-category").allTextContents())],["Casa e mesa"]);
 await s.getByRole("combobox",{name:"Filtrar por departamento"}).selectOption("Escritório");
 await s.getByRole("heading",{name:"Escritório",exact:true}).waitFor();
 assert.deepEqual([...new Set(await s.locator(".classic-product-category").allTextContents())],["Escritório"]);
 await s.getByRole("button",{name:"Voltar à vitrine",exact:true}).click();
 await s.getByRole("searchbox",{name:"Buscar produtos"}).fill("Caneca Índigo");
 await s.getByRole("button",{name:"Buscar",exact:true}).click();
 await s.getByRole("heading",{name:"Produtos",exact:true}).waitFor();
 assert.equal(await s.locator(".virtual-product").count(),1);
 await s.locator(".virtual-product-name").click();await s.locator("[data-store-detail]").waitFor();
 await s.getByRole("searchbox",{name:"Buscar produtos"}).fill("Luminária");
 await s.getByRole("button",{name:"Buscar",exact:true}).click();
 await s.locator(".virtual-product-name").first().waitFor();assert.match(await s.locator(".virtual-product-name").innerText(),/Luminária/);
 await capture(p,width,"publico","busca");
}
(async()=>{await ready();const browser=await chromium.launch();try{
 const warm=await pageFor(browser,1280);try{await goto(warm,"/loja/~classico");await visible(warm);await goto(warm,"/__f03_preview?mode=casa");await visible(warm)}finally{await warm.close()}
 for(const width of widths){for(const mode of ["casa","esporte","escuro"]){const p=await pageFor(browser,width);try{await preview(p,width,mode)}finally{await p.close()}}
 const p=await pageFor(browser,width);try{await publicControls(p,width)}finally{await p.close()}}
 const p=await pageFor(browser,390);try{await goto(p,"/__f03_preview?mode=restrito");await store(p).locator(".virtual-product").first().waitFor();const s=store(p);
 assert.equal(await s.locator(".virtual-search,.classic-navigation,.virtual-bag,.virtual-pricing,.virtual-product-cta,.virtual-hero").count(),0);
 await s.locator(".virtual-product-photo").first().click();await s.locator("[data-store-detail]").waitFor();assert.equal(await s.locator(".classic-prices,.classic-detail-buy,.classic-related").count(),0);await capture(p,390,"restrito","produto");
 }finally{await p.close()}
 assert.equal(records.length,61);
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{save();server.kill()});
