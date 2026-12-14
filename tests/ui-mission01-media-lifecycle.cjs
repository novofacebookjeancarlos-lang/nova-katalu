const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const fs=require("node:fs");
const base="http://127.0.0.1:4198";
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAHgAAABQCAIAAABd+SbeAAABUElEQVR42u3dsU0DMRgFYGLdOkzALFQ0GSJlhqChYhYmoGYC2gxAQZmAELLPz/b32kty0qd3zp3yWzl8fF7upH0KAtCgBTRo0AIatIBOzfb74cfzC6O/5/X0pNGWDtACGrSABu0+Oilvx/efDj0834Nu6Hv9mmTxbWjim2/J5N7mIM7nLpMpV/+cOaHr6kRZl1mV06zLxMpR1mVu5RzrMr1yiLVH8DWg9yxa31Jr9ALQ+1esY6k1GjTooa/iXufVaNCgBTRo0AhAg5aBoHv9St3rvBoNGvS4V3HHqRqNXgN6z4r1HRLT6GWg9yla95nHiEa3VkiYLE1ZOtpZhMzvBq3RLURypqSzvgzrukTNosfdddTSSZv4T9xa8W3075+r7WFpzm1XVoUVwD7DJR6gPYKDFtCgQQto0AIaNGgBPUgO/h5Eo0ELaNCgBTRoAZ2aL2rHXim0sDiNAAAAAElFTkSuQmCC","base64");
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4198","--strictPort"],{env:{...process.env,VITE_SUPABASE_URL:"https://fixture.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"ignore"});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function run(browser,width){
 const context=await browser.newContext({viewport:{width,height:900},reducedMotion:"reduce"});
 const dir=process.env.MISSION01_SCREENSHOTS;
 if(dir){fs.mkdirSync(dir,{recursive:true});await context.tracing.start({screenshots:true,snapshots:true});}
 await context.addInitScript(()=>{
  const urls=new Set(),created=URL.createObjectURL.bind(URL),revoked=URL.revokeObjectURL.bind(URL);
  URL.createObjectURL=value=>{const url=created(value);urls.add(url);return url;};
  URL.revokeObjectURL=url=>{urls.delete(url);return revoked(url);};
  window.fixtureUrls=urls;
  window.fixtureVitals={lcp:null,cls:0};
  try{new PerformanceObserver(list=>{for(const e of list.getEntries())window.fixtureVitals.lcp=e.startTime;}).observe({type:"largest-contentful-paint",buffered:true});}catch{}
  try{new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)window.fixtureVitals.cls+=e.value;}).observe({type:"layout-shift",buffered:true});}catch{}
 });
 const page=await context.newPage(),requests=[];
 await page.route(base+"/api/media?*",async route=>{
  const key=new URL(route.request().url()).searchParams.get("key");
  const token=await route.request().headerValue("authorization"),n=Number(key.match(/-(\d+)\.webp$/)[1]);
  requests.push({key,token,n});
  assert.equal(token,key.includes("000000000001/product")?"Bearer fixture-token-a":"Bearer fixture-token-b");
  if(n===99)return route.fulfill({status:404,body:"missing"});
  await wait(n>=100?1000:180);
  await route.fulfill({contentType:"image/png",body:png}).catch(()=>{});
 });
 await page.route(base+"/__mission01_lifecycle",route=>route.fulfill({contentType:"text/html",body:'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">import RefreshRuntime from "/@react-refresh";RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;await import("/tests/fixtures/mission01-media-lifecycle.tsx");</script></body></html>'}));
 await page.goto(base+"/__mission01_lifecycle");
 const main=page.getByAltText("Foto principal");
 await main.evaluate(async img=>{await img.decode();if(img.naturalWidth!==120)throw Error("fixture not decoded");});
 await page.getByAltText("Foto repetida").evaluate(img=>img.decode());
 await page.getByRole("img",{name:"Foto indisponível"}).waitFor();
 assert.equal(requests.filter(r=>r.n===10).length,1);
 const old=await main.getAttribute("src");
 if(dir)await page.screenshot({path:dir+"/lifecycle-"+width+".png"});
 await page.getByRole("button",{name:"Carregar fila"}).click();
 await page.waitForFunction(()=>document.querySelector('button')!==null);
 for(let i=0;i<40&&requests.filter(r=>r.n>=100).length<6;i++)await wait(25);
 assert.equal(requests.filter(r=>r.n>=100).length,6);
 await page.getByRole("button",{name:"Trocar conta e loja"}).click();
 await page.waitForFunction(previous=>document.querySelector('img[alt="Foto principal"]')?.src.startsWith("blob:")&&document.querySelector('img[alt="Foto principal"]').src!==previous,old);
 await main.evaluate(img=>img.decode());
 await page.getByAltText("Foto repetida").evaluate(img=>img.decode());
 assert.equal(await page.evaluate(url=>fetch(url).then(()=>true,()=>false),old),false);
 await wait(1100);
 assert.equal(requests.filter(r=>r.n>=100).length,6,"aborted queue must not issue new requests");
 assert.equal(requests.filter(r=>r.token==="Bearer fixture-token-b"&&r.n===10).length,1);
 await page.getByRole("button",{name:"Sair",exact:true}).click();
 await page.waitForFunction(()=>window.fixtureUrls.size===0);
 const stats=await page.evaluate(()=>({vitals:window.fixtureVitals,activeBlobUrls:window.fixtureUrls.size}));
 console.log("MISSION01 lifecycle",JSON.stringify({width,requests:requests.length,cancelledQueue:6,...stats}));
 if(dir)await context.tracing.stop({path:dir+"/lifecycle-"+width+".zip"});
 await context.close();
}
(async()=>{
 for(let i=0;i<120;i++){if(await fetch(base).then(r=>r.ok,()=>false))break;if(i===119||server.exitCode!==null)throw Error("Vite unavailable");await wait(250);}
 const browser=await chromium.launch();
 try{for(const width of [390,1440])await run(browser,width);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.kill());
