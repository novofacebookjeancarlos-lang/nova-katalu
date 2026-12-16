const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const fs=require("node:fs");
const axe=require("axe-core");
const {verifyFieldAccessibility}=require("./field-accessibility-fixture.cjs");
const base="http://127.0.0.1:4252",out="artifacts/marketing-visual";
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4252","--strictPort"],{env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"inherit"});
async function run(){
 fs.mkdirSync(out,{recursive:true});
 for(let i=0;i<120;i++){if(await fetch(base).then(r=>r.ok,()=>false))break;if(i===119||server.exitCode!==null)throw Error("Vite indisponível");await new Promise(r=>setTimeout(r,250));}
 const browser=await chromium.launch();
 try{for(const width of [375,390,768,1024,1280,1440,1920]){
 const context=await browser.newContext({viewport:{width,height:900},permissions:["clipboard-read","clipboard-write"]});
 const page=await context.newPage();
 await page.route("**/*",route=>route.request().url().startsWith(base)?route.continue():route.abort());
 await page.route(base+"/__marketing",route=>route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Marketing</title></head><body data-platform-controls><div id="root"></div><nav aria-label="Suporte da plataforma"><a class="platform-support" data-platform-support-link href="#root">Suporte</a></nav><script type="module">import RefreshRuntime from "/@react-refresh";RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;import("/tests/fixtures/marketing-visual-harness.tsx").then(m=>m.mount());</script></body></html>'}));
 await page.goto(base+"/__marketing");
 await page.getByRole("button",{name:"Novo cupom"}).waitFor();
 await page.getByText("OFERTA0",{exact:true}).waitFor();await page.evaluate(()=>document.fonts.ready);
 const checkButtons=async()=>{const defects=await page.locator("tbody button").evaluateAll(buttons=>buttons.flatMap(b=>{const css=getComputedStyle(b),range=document.createRange();const walker=document.createTreeWalker(b,NodeFilter.SHOW_TEXT);const issues=[];while(walker.nextNode()){const n=walker.currentNode;if(!n.textContent.trim()||getComputedStyle(n.parentElement).visibility==="hidden")continue;range.selectNodeContents(n);const lines=[...range.getClientRects()];if(lines.length>1||lines.some(r=>r.right>b.getBoundingClientRect().right+1||r.left<b.getBoundingClientRect().left-1))issues.push(n.textContent);}return issues.length||css.whiteSpace!=="nowrap"?[{label:b.textContent,issues,whiteSpace:css.whiteSpace,width:b.offsetWidth,height:b.offsetHeight}]:[]}));assert.deepEqual(defects,[],"action label geometry "+width);};
 const checkLayout=async()=>{await checkButtons();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"overflow "+width);assert.equal(await page.locator("[data-platform-support-link]").evaluate(el=>getComputedStyle(el).position),"static");};
 const checkAxe=async()=>{await page.addScriptTag({content:axe.source});const violations=await page.evaluate(async()=> (await axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}})).violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})));assert.deepEqual(violations,[]);};
 await checkLayout();await page.screenshot({path:out+"/coupons-"+width+".png",fullPage:true,animations:"disabled"});await checkAxe();
 await page.getByRole("button",{name:"Próxima página"}).click();await page.getByText("OFERTA11",{exact:true}).waitFor();
 await page.getByRole("searchbox",{name:"Buscar cupom"}).fill("OFERTA0");assert.equal(await page.locator("tbody tr").count(),1);
 await page.getByRole("searchbox",{name:"Buscar cupom"}).fill("");
 await page.getByRole("button",{name:"Novo cupom"}).click();let dialog=page.getByRole("dialog");await dialog.waitFor();
 // Field-only regression: retain all original marketing assertions.
 const exactCode=dialog.getByLabel("Código",{exact:true});
 await exactCode.waitFor();
 assert.match(await exactCode.ariaSnapshot(),/textbox "Código"/);
 assert.equal(await exactCode.evaluate(el=>el.getAttribute("aria-describedby").split(/\s+/).map(id=>el.getRootNode().getElementById(id)?.textContent).join(" ")),"De 3 a 32 caracteres: letras, números, hífen ou sublinhado.");
 if([390,768,1440,1920].includes(width))await verifyFieldAccessibility(browser,width,base,out);
 await dialog.getByLabel("Código").fill("NOVO10");await dialog.getByLabel("Desconto (%)").fill("10");await dialog.getByLabel("Exclusivo para primeira compra").check();
 const box=await dialog.getByRole("checkbox",{name:/Exclusivo/}).boundingBox();assert.ok(box.width<=24&&box.height<=24);
 await page.screenshot({path:out+"/coupon-form-"+width+".png",animations:"disabled"});await checkAxe();
 await dialog.getByRole("button",{name:"Salvar cupom"}).click();await dialog.waitFor({state:"hidden"});await page.getByText("NOVO10",{exact:true}).waitFor();
 await page.getByRole("button",{name:"Editar cupom NOVO10"}).click();dialog=page.getByRole("dialog");assert.equal(await dialog.getByLabel("Desconto (%)").inputValue(),"10");await dialog.getByLabel("Desconto (%)").fill("15");await dialog.getByRole("button",{name:"Salvar cupom"}).click();await dialog.waitFor({state:"hidden"});assert.match(await page.getByText("NOVO10",{exact:true}).locator("xpath=ancestor::tr").textContent(),/15%/);
 await page.getByRole("button",{name:/Campanhas/}).click();await page.getByText("Natal especial",{exact:true}).waitFor();await checkLayout();await page.screenshot({path:out+"/campaigns-"+width+".png",fullPage:true,animations:"disabled"});
 await page.getByRole("button",{name:"Copiar divulgação"}).click();await page.getByRole("button",{name:"Copiado",exact:true}).waitFor();assert.match(await page.evaluate(()=>navigator.clipboard.readText()),/utm_campaign=campaign-1/);
 await page.getByRole("button",{name:"Nova campanha"}).click();dialog=page.getByRole("dialog");await dialog.getByLabel("Nome da campanha").fill("Campanha teste");await dialog.getByLabel("Mensagem").fill("Nova oferta");await dialog.getByLabel("Ativar campanha").check();await dialog.getByRole("button",{name:"Salvar campanha"}).click();await dialog.waitFor({state:"hidden"});await page.getByText("Campanha teste",{exact:true}).waitFor();await checkLayout();
 console.log("Marketing visual PASS",width);await context.close();
 }}finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.kill());
