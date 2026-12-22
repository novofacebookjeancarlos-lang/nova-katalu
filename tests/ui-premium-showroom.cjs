const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const {mkdirSync}=require("node:fs");
const base="http://127.0.0.1:4293",dir="artifacts/premium-showroom";
mkdirSync(dir,{recursive:true});
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4293","--strictPort"],{env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"inherit"});
(async()=>{
 let browser;
 try{
  for(let i=0;i<150;i++){if(await fetch(base).then(r=>r.ok,()=>false))break;await new Promise(r=>setTimeout(r,300));}
  browser=await chromium.launch({headless:true});
  for(const width of [390,768,1440]){
   const page=await browser.newPage({viewport:{width,height:900}});
   await page.goto(base+"/loja/~premium-showroom",{waitUntil:"domcontentloaded"});
   const stage=page.locator(".sr-stage");
   page.on("pageerror",error=>console.error("PAGE ERROR",error));
   await page.locator('.sr-stage[data-hydrated="true"]').waitFor();
   await page.waitForTimeout(3500);
   await page.locator('.sr-stage[data-hydrated="true"]').waitFor();
   const next=stage.getByRole("button",{name:"Próxima peça"}).first();
   await next.click();
   await page.locator('[data-centered="1"]').waitFor();
   await page.waitForTimeout(1000);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
   await page.screenshot({path:dir+"/arara-"+width+".png"});
   const active=stage.locator('[data-showroom-garment="1"]');
   // The source pendulum never stops completely. Playwright's stable-element
   // click would wait forever; click the actual hit-tested moving garment.
   const rect=await active.boundingBox();
   assert(rect);
   const point={x:rect.x+rect.width/2,y:rect.y+rect.height/2};
   assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.getAttribute("data-showroom-garment"),point),"1");
   await page.mouse.click(point.x,point.y);
   await stage.locator("#detail-title").waitFor();
   await stage.getByRole("radio",{name:"Costas"}).waitFor();
   await stage.getByRole("radio",{name:"Costas"}).click();
   await page.waitForTimeout(1200);
   await page.screenshot({path:dir+"/costas-"+width+".png"});
   await stage.getByRole("button",{name:"Ver disponibilidade"}).last().click();
   const drawer=stage.getByRole("dialog",{name:"Disponibilidade"});
   await drawer.waitFor();
   await drawer.getByRole("button",{name:"M",exact:true}).click();
   await page.screenshot({path:dir+"/compra-"+width+".png"});
   await drawer.getByRole("button",{name:"Adicionar à sacola",exact:true}).click();
   await page.getByRole("dialog",{name:/Minha sacola/}).waitFor();
   assert((await page.getByRole("dialog",{name:/Minha sacola/}).innerText()).includes("M"));
   await page.close();
  }
 }finally{await browser?.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
