const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const base="http://127.0.0.1:4196";
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4196","--strictPort"],{env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"ignore"});
(async()=>{
 for(let i=0;i<120;i++){if(await fetch(base).then(r=>r.ok,()=>false))break;if(i===119||server.exitCode!==null)throw Error("Servidor indisponível");await new Promise(r=>setTimeout(r,250));}
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage();
  const requests=[];const renderTimes=[];let external=0;
  await page.route("https://external.invalid/**",route=>{external++;return route.abort();});
  await page.route(base+"/api/media?*",async route=>{
   const token=await route.request().headerValue("authorization");requests.push(token);
   return route.fulfill({contentType:"image/png",body:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/g1cAAAAASUVORK5CYII=","base64")});
  });
  await page.route(base+"/__eva_media_test",route=>route.fulfill({contentType:"text/html",body:`<!doctype html><html lang="pt-BR"><head><title>Fixture de mídia</title></head><body><div id="root"></div><script type="module">
 import RefreshRuntime from "/@react-refresh";RefreshRuntime.injectIntoGlobalHook(window);
 window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;
 await import("/tests/fixtures/eva-private-preview.tsx");
 </script></body></html>`}));
  const started=performance.now();
  await page.goto(base+"/__eva_media_test");
  const privateImage=page.getByAltText("Imagem privada");
  await page.waitForFunction(()=>document.querySelector('img[alt="Imagem privada"]')?.getAttribute("src")?.startsWith("blob:"));
  await privateImage.evaluate(async image=>{await image.decode();if(!image.naturalWidth)throw Error("private preview did not decode");});
  renderTimes.push(performance.now()-started);
  await page.getByAltText("Imagem duplicada").evaluate(async image=>{await image.decode();});
  const blob=await privateImage.getAttribute("src");
  assert.deepEqual(requests,["Bearer synthetic-preview-token"]);assert.equal(external,0);
  assert.equal(await page.getByAltText("Imagem distante").count(),0);
  await page.locator("#distant-image").scrollIntoViewIfNeeded();
  await page.getByAltText("Imagem distante").evaluate(async image=>{await image.decode();});
  assert.deepEqual(requests,["Bearer synthetic-preview-token","Bearer synthetic-preview-token"]);
  if(process.env.MISSION01_SCREENSHOTS){require("node:fs").mkdirSync(process.env.MISSION01_SCREENSHOTS,{recursive:true});await page.screenshot({path:process.env.MISSION01_SCREENSHOTS+"/private-preview.png"}); }
  await page.getByRole("button",{name:"Sair"}).click();
  await page.waitForFunction(()=>!document.querySelector('img[alt="Imagem privada"]')?.getAttribute("src"));
  assert.equal(await page.evaluate(async url=>fetch(url).then(()=>true,()=>false),blob),false,"logout must revoke previous blob");
  await page.getByRole("button",{name:"Vitrine pública"}).click();
  await page.getByAltText("Imagem pública").evaluate(async image=>{await image.decode();if(!image.naturalWidth)throw Error("public image did not decode");});
  assert.equal(requests.at(-1),null);assert.equal(external,0);
  console.log("M09 media browser PASS: same-origin bearer, logout revokes blob, anonymous public img",JSON.stringify({fixtureRenderMs:Math.round(renderTimes[0]),requests:requests.length,external}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.kill());
