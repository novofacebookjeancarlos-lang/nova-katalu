const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const fs=require("node:fs");
const axe=require("axe-core");
const base="http://127.0.0.1:4251",out="artifacts/ux-01";
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4251","--strictPort"],{env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"inherit"});
async function run(){
 fs.mkdirSync(out,{recursive:true});
 for(let i=0;i<120;i++){if(await fetch(base).then(r=>r.ok,()=>false))break;if(i===119||server.exitCode!==null)throw Error("Vite indisponível");await new Promise(r=>setTimeout(r,250));}
 const browser=await chromium.launch();
 try{for(const width of [390,768,1440,1920])for(const reducedMotion of ["no-preference","reduce"]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion});
  await page.route("**/*",route=>route.request().url().startsWith(base)?route.continue():route.abort());
  await page.route(base+"/__ux01",route=>route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>UX-01</title></head><body data-platform-controls><div id="root"></div><script type="module">import RefreshRuntime from "/@react-refresh";RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;import("/tests/fixtures/ux-01-action-harness.tsx").then(m=>m.mount());</script></body></html>'}));
  await page.goto(base+"/__ux01");const shop=page.getByRole("region",{name:"Lojista"}),button=shop.locator(".ui-button");
  await button.waitFor();await page.waitForFunction(()=>document.fonts.status==="loaded");
  for(const label of ["Botão nativo","Botão legado","Botão no portal"]){const target=page.getByRole("button",{name:label,exact:true});const b=await target.boundingBox();await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();assert.equal(await target.evaluate(el=>getComputedStyle(el).scale),reducedMotion==="reduce"?"1":"0.98",label);await page.mouse.up();await page.waitForTimeout(120);}
  const size=()=>button.evaluate(b=>[b.offsetWidth,b.offsetHeight]);const initial=await size();assert.ok(initial[0]>=44&&initial[1]>=44);
  await button.focus();assert.equal(await button.evaluate(b=>b===b.getRootNode().activeElement),true);
  const rect=await button.boundingBox();await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);await page.mouse.down();
  // A 120ms CSS transition need not finish at the next wall-clock sample.
  // Wait for the real transform transition, then assert the exact intended endpoint.
  const pressed=await button.evaluate(async b=>{
    getComputedStyle(b).transform;
    await Promise.all(b.getAnimations().filter(a=>a instanceof CSSTransition&&a.transitionProperty==="transform").map(a=>a.finished));
    const t=getComputedStyle(b).transform,m=t==="none"?new DOMMatrixReadOnly():new DOMMatrixReadOnly(t);
    return {x:m.a,y:m.d,active:b.matches(":active"),transition:b.getAnimations().some(a=>a instanceof CSSTransition&&a.transitionProperty==="transform"&&a.playState==="running")};
  });
  assert.equal(pressed.active,true);assert.equal(pressed.transition,false);
  assert.equal(pressed.x,reducedMotion==="reduce"?1:0.97);assert.equal(pressed.y,reducedMotion==="reduce"?1:0.97);
  await page.mouse.up();
  await shop.getByRole("button",{name:"Salvando…",exact:true}).waitFor();assert.equal(await button.isDisabled(),true);assert.deepEqual(await size(),initial);
  await button.evaluate(b=>b.click());assert.equal(await shop.getByLabel("Solicitações de publicação").textContent(),"1");
  await page.screenshot({path:out+"/busy-"+width+"-"+reducedMotion+".png",animations:"disabled"});
  await shop.getByRole("button",{name:"Confirmar retorno"}).click();await shop.getByRole("button",{name:"Salvo",exact:true}).waitFor();assert.match(await shop.getByLabel("Rascunho normalizado").textContent(),/normalized/);assert.deepEqual(await size(),initial);
  await button.hover();const palette=await button.evaluate(b=>({color:getComputedStyle(b).color,bg:getComputedStyle(b).backgroundColor}));assert.equal(palette.color,"rgb(255, 255, 255)");assert.notEqual(palette.bg,"rgb(255, 255, 255)");
  await page.screenshot({path:out+"/success-"+width+"-"+reducedMotion+".png",animations:"disabled"});
  await shop.getByRole("button",{name:"Editar revisão"}).click();await shop.getByRole("button",{name:"Salvar configurações",exact:true}).waitFor();assert.equal(await button.getAttribute("data-state"),"idle");await shop.getByRole("button",{name:"Salvar configurações",exact:true}).click();
  await shop.getByRole("button",{name:"Recusar retorno"}).click();await shop.getByRole("button",{name:"Tentar novamente",exact:true}).waitFor();assert.deepEqual(await size(),initial);assert.equal(await button.getAttribute("data-state"),"error");
  const control=page.getByRole("region",{name:"Control"});await control.locator("form").evaluate(form=>{for(let i=0;i<2;i++)form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));});
  await control.getByRole("button",{name:"Salvando…",exact:true}).waitFor();assert.equal(await control.getByLabel("Solicitações do formulário").textContent(),"1");await control.getByRole("button",{name:"Encerrar retorno"}).click();await control.getByRole("button",{name:"Salvar dados"}).waitFor();
  await page.addScriptTag({content:axe.source});assert.deepEqual(await page.evaluate(async()=> (await axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}})).violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))),[]);
  console.log("UX-01 PASS",width,reducedMotion);await page.close();
 }}finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.kill());
