const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const fs=require("node:fs");
const base="http://127.0.0.1:4197";
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4197","--strictPort"],{env:{...process.env,VITE_SUPABASE_URL:"https://fixture.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"ignore"});
(async()=>{
 for(let i=0;i<120;i++){if(await fetch(base).then(r=>r.ok,()=>false))break;if(i===119||server.exitCode!==null)throw Error("Vite unavailable");await new Promise(r=>setTimeout(r,250));}
 const browser=await chromium.launch();
 try{
  for(const width of [390,768,1440,1920]){
   const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
   const reads=[];
   await page.route(base+"/api/media?*",route=>{
    reads.push(new URL(route.request().url()).searchParams.get("key"));
    return route.fulfill({contentType:"image/png",body:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/g1cAAAAASUVORK5CYII=","base64")});
   });
   await page.route(base+"/__mission01_media",route=>route.fulfill({contentType:"text/html",body:'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">import RefreshRuntime from "/@react-refresh";RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;await import("/tests/fixtures/mission01-responsive-media.tsx");</script></body></html>'}));
   await page.goto(base+"/__mission01_media");
   const label=width<=850?"Banner mobile":"Banner desktop";
   const visible=page.getByAltText(label+" — banner 1 de 1");
   await visible.evaluate(async img=>{await img.decode();if(!img.naturalWidth)throw Error("banner failed");});
   await page.waitForTimeout(400);
   assert.equal(reads.length,1,"only the visible device may download: "+width);
   assert.ok(reads[0].endsWith((width<=850?"000000000021":"000000000020")+".webp"));
   if(process.env.MISSION01_SCREENSHOTS){fs.mkdirSync(process.env.MISSION01_SCREENSHOTS,{recursive:true});await page.screenshot({path:process.env.MISSION01_SCREENSHOTS+"/banner-"+width+".png"});}
   console.log("MISSION01 responsive banner",JSON.stringify({width,reads:reads.length}));
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.kill());
