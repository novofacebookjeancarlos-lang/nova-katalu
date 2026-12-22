const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const {mkdirSync}=require("node:fs");
const path=require("node:path");
const axe=require("axe-core");
const base="http://127.0.0.1:4287",dir="artifacts/premium-menswear";
mkdirSync(dir,{recursive:true});
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4287","--strictPort"],{
 env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"inherit"
});
async function ready(){
 for(let i=0;i<120&&server.exitCode===null;i++){
  if(await fetch(base).then(r=>r.ok,()=>false))return;
  await new Promise(r=>setTimeout(r,300));
 }
 throw Error("Servidor de teste indisponível");
}
async function views(page,width){
 await page.goto(base+"/loja/~premium-masculino",{waitUntil:"domcontentloaded"});
 const rail=page.locator(".pm-rail-stage");
 await rail.locator("[data-angle-media=true]").first().waitFor();
 await page.waitForFunction(()=>[...document.querySelectorAll(".pm-rail-stage img")].length===12&&[...document.querySelectorAll(".pm-rail-stage img")].every(img=>img.complete&&img.naturalWidth>0));
 assert.equal(await page.locator(".pm-rail-profile img").count(),6);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
 await page.screenshot({path:path.join(dir,`arara-${width}.png`)});
 await page.getByRole("button",{name:"Retirar da arara"}).click();
 const dialog=page.locator("dialog.pm-inspect");
 await dialog.waitFor({state:"visible"});
 for(const label of ["Frente","Lateral","Costas"]){
  await dialog.getByRole("button",{name:label,exact:true}).click();
  const face=dialog.locator('.pm-inspect-face[aria-hidden="false"] img');
  await face.waitFor();
  await page.waitForFunction(()=>{const img=document.querySelector('.pm-inspect-face[aria-hidden="false"] img');return img?.complete&&img.naturalWidth>0;});
  assert((await face.getAttribute("src")).includes(({Frente:"front",Lateral:"side",Costas:"back"})[label]+".webp"));
  await page.screenshot({path:path.join(dir,`vista-${width}-${label}.png`)});
 }
 await page.addScriptTag({content:axe.source});
 const violations=await page.evaluate(async()=> (await axe.run(".pm-inspect",{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})));
 assert.deepEqual(violations,[]);
 await dialog.getByRole("button",{name:"Voltar à arara"}).click();
 await dialog.waitFor({state:"hidden"});
 await page.getByRole("button",{name:"Próxima peça"}).click();
 assert.match(await page.locator(".pm-caption-product").innerText(),/Jeans Straight/);
 await page.getByRole("button",{name:"Retirar da arara"}).click();
 await dialog.getByRole("button",{name:"Ver detalhes e tamanhos"}).click();
 await page.locator("[data-store-detail]").waitFor();
 await page.getByRole("button",{name:"40",exact:true}).click();
 assert.equal(await page.getByRole("button",{name:"40",exact:true}).getAttribute("aria-pressed"),"true");
}
(async()=>{
 await ready();
 const browser=await chromium.launch();
 try{
  for(const width of [390,768,1440]){
   const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
   await page.route("https://vitrina-test.supabase.co/**",route=>route.fulfill({json:[]}));
   try{await views(page,width);console.log("PREMIUM_VISUAL_PASS",width);}
   finally{await page.close();}
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>server.kill());
