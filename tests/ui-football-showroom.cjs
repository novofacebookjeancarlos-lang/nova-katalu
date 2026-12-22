const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const {mkdirSync,writeFileSync}=require("node:fs");
const base="http://127.0.0.1:4294",dir="artifacts/premium-showroom";
mkdirSync(dir,{recursive:true});
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4294","--strictPort"],{env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"inherit"});
async function clickGarment(page,stage,index){
 const active=stage.locator('[data-showroom-garment="'+index+'"]'),r=await active.boundingBox();assert(r);
 const point={x:r.x+r.width/2,y:r.y+r.height/2};
 assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.getAttribute("data-showroom-garment"),point),String(index));
 await page.mouse.click(point.x,point.y);
}
async function verify(browser,width,height,reducedMotion="no-preference"){
 const page=await browser.newPage({viewport:{width,height},reducedMotion});
 const errors=[],imageResponses=[];
 page.on("pageerror",error=>errors.push(error.message));
 page.on("response",r=>{if(r.url().includes("/store-demos/futebol/products/"))imageResponses.push(r.status());});
 await page.goto(base+"/loja/~futebol",{waitUntil:"domcontentloaded"});
 const stage=page.locator('.sr-stage[data-hydrated="true"][data-photo-rack="true"]');
 await stage.waitFor();await stage.locator('[data-centered="2"]').waitFor();await page.waitForTimeout(1000);
 assert.equal(await stage.locator("[data-centered]").getAttribute("data-centered"),"2","stable initial selection after viewport measurement");
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
 const assertStageFixed=async()=>assert.deepEqual(await stage.evaluate(el=>[el.scrollLeft,el.scrollTop]),[0,0],"stage must not scroll when an animated offscreen control receives focus");
 await stage.evaluate(el=>{el.scrollLeft=170;el.scrollTop=170;});await assertStageFixed();
 assert(imageResponses.length>=3&&imageResponses.every(status=>status===200||status===304),"photographs must load");
 assert((await stage.locator('[data-showroom-garment]').count())<20);
 const caption=await stage.locator('.sr-photo-caption:not([inert]) .sr-photo-cta').boundingBox();
 const pager=await stage.getByRole("button",{name:"Próxima peça"}).first().boundingBox();
 assert(caption&&pager&&caption.y+caption.height+12<=pager.y,"caption/pager separation");
 const photo=state=>page.screenshot({path:dir+"/arq90-"+state+"-"+width+"x"+height+"-"+reducedMotion+".png"});
 await photo("rack");
 await page.addScriptTag({path:require.resolve("axe-core/axe.min.js")});
 const findings=await page.evaluate(async()=>await axe.run(".sr-stage",{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}}));
 writeFileSync(dir+"/arq90-axe-"+width+"x"+height+"-"+reducedMotion+".json",JSON.stringify(findings.violations,null,2));
 assert.deepEqual(findings.violations.map(v=>v.id),[],"WCAG A/AA violations in rack");
 await stage.getByRole("button",{name:"Próxima peça"}).first().click();
 await stage.locator('[data-centered="3"]').waitFor();await page.waitForTimeout(650);
 await clickGarment(page,stage,3);await stage.locator("#detail-title").waitFor();await page.waitForTimeout(750);
 const detail=stage.locator(".sr-photo-detail");
 const detailBox=await detail.boundingBox(),cta=await detail.getByRole("button",{name:"Ver disponibilidade"}).boundingBox();
 assert(detailBox&&cta&&cta.y+cta.height<=detailBox.y+detailBox.height,"primary action initially visible");
 await photo("front");assert.match(await stage.locator("#detail-title").innerText(),/Palmeiras/);
 await stage.getByRole("radio",{name:"Costas"}).click();await page.waitForTimeout(800);
 assert.equal(await stage.getByRole("radio",{name:"Costas"}).getAttribute("aria-checked"),"true");await photo("back");
 await stage.getByRole("button",{name:"Voltar à arara",exact:true}).click();await stage.locator("#detail-title").waitFor({state:"detached"});await page.waitForTimeout(750);
 await stage.locator('[data-centered="3"]').waitFor();await clickGarment(page,stage,3);
 await stage.locator('.sr-photo-detail').getByRole("button",{name:"Ver disponibilidade"}).click();
 const drawer=stage.getByRole("dialog",{name:"Disponibilidade"});await drawer.waitFor();
 await drawer.getByRole("button",{name:"Fechar",exact:true}).evaluate(el=>el.scrollIntoView({block:"nearest",inline:"nearest"}));
 await drawer.getByRole("button",{name:"Fechar",exact:true}).click();await drawer.waitFor({state:"hidden"});await assertStageFixed();
 await stage.locator(".sr-photo-detail").getByRole("button",{name:"Ver disponibilidade"}).click();await drawer.waitFor();await assertStageFixed();
 await drawer.getByRole("button",{name:"M",exact:true}).click();await photo("compra");
 await drawer.getByRole("button",{name:"Adicionar à sacola",exact:true}).click();
 const bag=page.getByRole("dialog",{name:/Minha sacola/});await bag.waitFor();
 assert.match(await bag.innerText(),/Palmeiras/);assert.match(await bag.innerText(),/\bM\b/);
 if(width===1440){
  await bag.getByRole("button",{name:"Fechar sacola"}).click();await bag.waitFor({state:"hidden"});
  await stage.locator('.sr-photo-detail').getByRole("button",{name:"Ver disponibilidade"}).click();
  await drawer.waitFor();await drawer.getByRole("button",{name:"M",exact:true}).click();
  await drawer.getByRole("spinbutton",{name:"Quantidade"}).fill("8");
  await drawer.getByRole("button",{name:"Adicionar à sacola",exact:true}).click();await bag.waitFor();
  assert.match(await bag.innerText(),/Quantidade acima do disponível/);
  await page.keyboard.press("Tab");assert(await bag.evaluate(el=>el.contains(document.activeElement)));
  await page.keyboard.press("Escape");await bag.waitFor({state:"hidden"});await drawer.waitFor();
 }
 assert.deepEqual(errors,[]);await page.close();
}
(async()=>{let browser;try{
 for(let i=0;i<150;i++){if(await fetch(base).then(r=>r.ok,()=>false))break;await new Promise(r=>setTimeout(r,300));}
 browser=await chromium.launch({headless:true});
 for(const [w,h] of [[390,650],[768,900],[1440,900],[1920,1080]])await verify(browser,w,h);
 await verify(browser,390,844,"reduce");
}finally{await browser?.close();server.kill();}})().catch(e=>{console.error(e);process.exitCode=1;});
