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
 // The upper filter changes only the rail, without navigation; lower menu remains independent.
 const railMenu=page.getByRole("navigation",{name:"Categorias da arara"});
 const gridMenu=page.getByRole("navigation",{name:"Categorias",exact:true});
 assert.equal(await railMenu.getByRole("button",{name:"Início",exact:true}).getAttribute("aria-pressed"),"true");
 assert.deepEqual(await railMenu.getByRole("button").allTextContents(),await gridMenu.getByRole("button").allTextContents());
 const menuGeometry=await railMenu.evaluate(nav=>{const bounds=nav.getBoundingClientRect();const buttons=[...nav.querySelectorAll("button")];const rows=new Map();for(const b of buttons){const rect=b.getBoundingClientRect(),style=getComputedStyle(b);if(style.backgroundColor!=="rgba(0, 0, 0, 0)"||style.borderTopWidth!=="0px")throw Error("Menu da arara com fundo ou caixa");const y=Math.round(rect.top);const row=rows.get(y)||[];row.push(rect);rows.set(y,row);}return [...rows.values()].map(row=>Math.abs((row[0].left+row.at(-1).right)/2-(bounds.left+bounds.right)/2));});
 assert(menuGeometry.every(delta=>delta<2),JSON.stringify(menuGeometry));
 const initialUrl=page.url(),gridCount=await page.locator(".pm-card").count();
 const header=await page.locator(".pm-store").first().elementHandle();
 await railMenu.getByRole("button",{name:"Camisas",exact:true}).click();
 await page.waitForFunction(()=>document.querySelectorAll("[data-garment]").length===2);
 assert.equal(page.url(),initialUrl);
 assert.equal(await page.locator(".pm-card").count(),gridCount);
 assert.equal(await gridMenu.getByRole("button",{name:"Início",exact:true}).getAttribute("aria-pressed"),"true");
 assert.equal(await header.evaluate(el=>el.isConnected),true);
 assert.equal(await railMenu.getByRole("button",{name:"Camisas",exact:true}).getAttribute("aria-pressed"),"true");
 await page.screenshot({path:path.join(dir,`menu-categoria-${width}.png`)});
 await railMenu.getByRole("button",{name:"Início",exact:true}).click();
 await page.waitForFunction(()=>{const garments=[...document.querySelectorAll("[data-garment]")];return garments.length===8&&garments.every(b=>getComputedStyle(b).opacity==="1"&&[...b.querySelectorAll("img")].every(i=>i.complete&&i.naturalWidth===645&&i.naturalHeight===1000));},{},{timeout:25000});
 assert.equal(await railMenu.getByRole("button",{name:"Início",exact:true}).getAttribute("aria-pressed"),"true");
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
 // Real normal-motion keyboard selection and original lift/return.
 await garments.nth(2).focus();
 await page.waitForFunction(()=>document.querySelector('[data-slot="clothing-rail-hero"]').getAttribute("data-active")==="2");
 await page.waitForFunction(()=>{const el=document.querySelector('[data-garment="2"] [data-turn]');return el&&getComputedStyle(el).opacity==="1"&&new DOMMatrix(getComputedStyle(el).transform).m11>.99;});
 await page.screenshot({path:path.join(dir,`arara-${width}.png`)});
 await page.keyboard.press("Enter");
 const dialog=page.getByRole("dialog",{name:"Camisa Oxford — azul-claro"});
 await dialog.waitFor({state:"visible"});
 assert(page.url().endsWith("/loja/~premium-masculino/produto/premium-demo-2"));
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
 await dialog.getByRole("button",{name:"Voltar à coleção"}).click();
 await dialog.waitFor({state:"hidden"});
 assert.notEqual(await page.evaluate(()=>document.body.style.overflow),"hidden");
 await page.locator("#pm-statement").scrollIntoViewIfNeeded();
 await page.waitForFunction(()=>{const el=document.querySelector(".pm-norte-intro [data-sf-reveal]");return el?.getAttribute("data-sf-reveal")==="true"&&Number(getComputedStyle(el).opacity)>.999;});
 await page.screenshot({path:path.join(dir,`scroll-${width}.png`)});
 await page.locator(".pm-products").evaluate(el=>el.scrollIntoView({block:"start",behavior:"instant"}));
 await page.waitForFunction(()=>{const el=document.querySelector(".pm-card[data-sf-reveal]"),img=el?.querySelector("img");return el?.getAttribute("data-sf-reveal")==="true"&&Number(getComputedStyle(el).opacity)>.999&&img?.complete&&img.naturalWidth>0;});
 await page.screenshot({path:path.join(dir,`colecao-${width}.png`)});
 const item=page.locator(".pm-card").first();
 assert.equal(await item.locator(".pm-card-photo").evaluate(el=>getComputedStyle(el).backgroundColor),"rgba(0, 0, 0, 0)");
 assert.match(await item.locator(".pm-card-availability").innerText(),/Cores[\s\S]*Off-white[\s\S]*Preto[\s\S]*Tamanhos[\s\S]*GG/);
 await item.getByRole("button",{name:/Ver costas de/}).click();
 await page.waitForFunction(()=>{const el=document.querySelector(".pm-card-stage");return el?.getAttribute("data-face")==="back"&&new DOMMatrix(getComputedStyle(el).transform).m11<-.999;});
 assert((await item.locator(".pm-card-back img").getAttribute("src")).endsWith("bone-back.webp"));
 assert(page.url().endsWith("/loja/~premium-masculino"));
 await page.screenshot({path:path.join(dir,`card-costas-${width}.png`)});
 await item.getByRole("button",{name:/Ver frente de/}).click();
 await page.waitForFunction(()=>document.querySelector(".pm-card-stage")?.getAttribute("data-face")==="front");
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
 await page.locator("#pm-lookbook-title").scrollIntoViewIfNeeded();
 await page.waitForFunction(()=>{const el=document.querySelector(".pm-norte-look-head");return el?.getAttribute("data-sf-reveal")==="true"&&Number(getComputedStyle(el).opacity)>.999;});
 await page.screenshot({path:path.join(dir,`lookbook-${width}.png`)});
 // Choose color and size in the shareable product dialog.
 await garments.nth(0).focus();
 await page.keyboard.press("Enter");
 const tee=page.locator('.pm-stillform-portal:not(.pm-sf-menu-portal) [role="dialog"]');
 await tee.waitFor();
 await tee.getByRole("button",{name:"Cor: Preto",exact:true}).click();
 await tee.getByRole("button",{name:"M",exact:true}).click();
 assert.equal(await tee.getByRole("button",{name:"M",exact:true}).getAttribute("aria-pressed"),"true");
 assert.equal(await tee.getByRole("button",{name:"Cor: Preto",exact:true}).getAttribute("aria-pressed"),"true");
 await page.waitForFunction(()=>document.querySelector('[data-sf-inspect-face="front"] img')?.getAttribute("src").endsWith("black-front.webp"));
 assert((await tee.locator('[data-sf-inspect-face="back"] img').getAttribute("src")).endsWith("black-back.webp"));
 assert.match(page.url(),/\/loja\/~premium-masculino\/produto\/[^/]+$/);
 await tee.getByRole("button",{name:"Aumentar quantidade"}).click();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
 assert.equal(await tee.getByRole("spinbutton",{name:"Quantidade"}).inputValue(),"2");
 await page.screenshot({path:path.join(dir,`compra-${width}.png`)});
 await tee.getByRole("button",{name:/Adicionar à sacola/}).click();
 const bag=page.locator('dialog.pm-bag[open]');
 await bag.waitFor();
 await tee.waitFor({state:"hidden"});
 assert.match(await bag.innerText(),/Preto\s*\/\s*M/);
 assert.match(await bag.innerText(),/Camiseta Heavyweight/);
 assert.match(await bag.innerText(),/2 itens/);
 await page.screenshot({path:path.join(dir,`sacola-${width}.png`)});
 await page.goto(base+"/loja/~premium-masculino/produto/premium-demo-2",{waitUntil:"domcontentloaded"});
 const direct=page.getByRole("dialog",{name:"Camisa Oxford — azul-claro"});
 await direct.waitFor();
 await direct.getByRole("button",{name:"G",exact:true}).click();
 assert.equal(await direct.getByRole("button",{name:"G",exact:true}).getAttribute("aria-pressed"),"true");
 assert((await direct.locator('[data-sf-inspect-face="front"] img').getAttribute("src")).endsWith("pale-blue-front.webp"));
 await page.screenshot({path:path.join(dir,`link-direto-${width}.png`)});

}
(async()=>{
 await ready();const browser=await chromium.launch();
 try{for(const width of [390,768,1440]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"no-preference"});
  await page.route("https://vitrina-test.supabase.co/**",route=>route.fulfill({json:[]}));
  try{await views(page,width);console.log("STILLFORM_VISUAL_PASS",width);}finally{await page.close();}
 }}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>server.kill());
