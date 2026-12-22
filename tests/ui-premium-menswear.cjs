const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const {mkdirSync}=require("node:fs");
const path=require("node:path");
const axe=require("axe-core");
const base="http://127.0.0.1:4287",dir="artifacts/premium-menswear";
mkdirSync(dir,{recursive:true});
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4287","--strictPort"],{env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"inherit"});
async function ready(){
 for(let i=0;i<150&&server.exitCode===null;i++){
  if(await fetch(base).then(r=>r.ok,()=>false))return;
  await new Promise(r=>setTimeout(r,300));
 }
 throw Error("Servidor indisponível");
}
async function views(page,width){
 await page.goto(base+"/loja/~premium-masculino",{waitUntil:"domcontentloaded"});
 const rail=page.locator('[data-slot="clothing-rail-hero"]'),garments=rail.locator("[data-garment]");
 await garments.first().waitFor();
 await page.waitForFunction(()=>{const a=[...document.querySelectorAll("[data-garment]")];return a.length===8&&a.every(b=>getComputedStyle(b).opacity==="1"&&[...b.querySelectorAll("img")].every(i=>i.complete&&i.naturalWidth===645&&i.naturalHeight===1000));},{},{timeout:25000});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
 assert.equal(await garments.count(),8);
 // Real normal-motion keyboard selection and original lift/return.
 await garments.nth(2).focus();
 await page.waitForFunction(()=>document.querySelector('[data-slot="clothing-rail-hero"]').getAttribute("data-active")==="2");
 await page.waitForFunction(()=>{const el=document.querySelector('[data-garment="2"] [data-turn]');return el&&getComputedStyle(el).opacity==="1"&&new DOMMatrix(getComputedStyle(el).transform).m11>.99;});
 await page.screenshot({path:path.join(dir,`arara-${width}.png`)});
 await page.keyboard.press("Enter");
 const dialog=page.getByRole("dialog",{name:"Camisa Oxford — azul-claro"});
 await dialog.waitFor({state:"visible"});
 await page.waitForFunction(()=>document.body.style.overflow==="hidden");
 const front=dialog.locator('[data-sf-inspect-face="front"] img'),back=dialog.locator('[data-sf-inspect-face="back"] img');
 assert((await front.getAttribute("src")).endsWith("pale-blue-front.webp"));
 assert((await back.getAttribute("src")).endsWith("pale-blue-back.webp"));
 await page.waitForFunction(()=>{const f=document.querySelector("[data-sf-figure]");return f&&f.getAnimations().length===0&&[...f.querySelectorAll("img")].every(i=>i.complete&&i.naturalWidth===645);});
 await page.screenshot({path:path.join(dir,`frente-${width}.png`)});
 await dialog.getByRole("button",{name:"Costas",exact:true}).click();
 await page.waitForFunction(()=>{const el=document.querySelector("[data-sf-spin]");return el&&new DOMMatrix(getComputedStyle(el).transform).m11<-.999;});
 await page.screenshot({path:path.join(dir,`costas-${width}.png`)});
 assert.equal(await dialog.getByRole("button",{name:"Costas",exact:true}).getAttribute("aria-pressed"),"true");
 const geometry=await dialog.locator('[data-sf-figure]').evaluate(el=>({width:el.getBoundingClientRect().width,h:el.getBoundingClientRect().height}));
 assert(geometry.width>100&&geometry.h>200);
 await page.addScriptTag({content:axe.source});
 const violations=await page.evaluate(async()=> (await axe.run(".pm-stillform-portal:not(.pm-sf-menu-portal)",{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})));
 assert.deepEqual(violations,[]);
 await dialog.getByRole("button",{name:"Voltar à arara"}).click();
 await dialog.waitFor({state:"hidden"});
 assert.notEqual(await page.evaluate(()=>document.body.style.overflow),"hidden");
 await page.locator("#pm-statement").scrollIntoViewIfNeeded();
 await page.waitForFunction(()=>document.querySelector(".pm-sf-editorial [data-sf-reveal]").getAttribute("data-sf-reveal")==="true");
 await page.screenshot({path:path.join(dir,`scroll-${width}.png`)});
 await page.locator("#pm-lookbook-title").scrollIntoViewIfNeeded();
 await page.screenshot({path:path.join(dir,`lookbook-${width}.png`)});
 await garments.nth(2).focus();
 await page.keyboard.press("Enter");
 await dialog.getByRole("button",{name:"Ver detalhes e tamanhos"}).click();
 await page.locator("[data-store-detail]").waitFor();
 await page.getByRole("button",{name:"M",exact:true}).click();
 assert.equal(await page.getByRole("button",{name:"M",exact:true}).getAttribute("aria-pressed"),"true");
}
(async()=>{
 await ready();const browser=await chromium.launch();
 try{for(const width of [390,768,1440]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"no-preference"});
  await page.route("https://vitrina-test.supabase.co/**",route=>route.fulfill({json:[]}));
  try{await views(page,width);console.log("STILLFORM_VISUAL_PASS",width);}finally{await page.close();}
 }}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>server.kill());
