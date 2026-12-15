const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const fs=require("node:fs");
const path=require("node:path");
const origin="http://127.0.0.1:4297";
const output=process.env.F02_OUTPUT||"artifacts/f02/navigation";
const baseline=process.env.F02_BASELINE==="1";
const directOnly=process.env.F02_DIRECT_ONLY==="1";
const widths=[375,390,768,1280,1440,1920];
const layouts=["classico","colecoes","vitrine2"];
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4297","--strictPort"],{env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"inherit"});
const records=[],geometry=[],errors=[];
const rootDir=path.join(output,"direct");
fs.mkdirSync(rootDir,{recursive:true});
function save(){
 fs.writeFileSync(path.join(output,"navigation.json"),JSON.stringify(records,null,2));
 fs.writeFileSync(path.join(output,"geometry.json"),JSON.stringify(geometry,null,2));
 fs.writeFileSync(path.join(output,"errors.json"),JSON.stringify(errors,null,2));
}
async function ready(){
 for(let i=0;i<160;i++){if(await fetch(origin).then(r=>r.ok,()=>false))return;if(server.exitCode!==null)break;await new Promise(r=>setTimeout(r,250))}
 throw Error("Vite indisponível");
}
async function prepare(browser,width){
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
 await page.route(url=>url.origin!==origin,r=>r.request().url().startsWith("https://vitrina-test.supabase.co/")?r.fulfill({json:[]}):r.abort());
 await page.route(url=>url.pathname==="/__f02_preview",route=>route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Prévia F02</title></head><body><div id="root"></div><script type="module">import RefreshRuntime from "/@react-refresh";RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;await import("/tests/fixtures/f02-preview-harness.tsx");</script></body></html>'}));
 return page;
}
const root=(page,id)=>page.locator('[data-storefront="'+id+'"]');
const bagButton=page=>page.locator('[data-storefront] button').filter({has:page.locator("svg")}).and(page.getByRole("button",{name:/Abrir carrinho|Abrir sacola|Minha sacola|Sacola, /i})).first();
const buyButton=page=>page.locator("[data-store-detail] .seg-buy,[data-vitrine2-product] .v2-product-buy").first();
async function goto(page,url){
 for(let attempt=0;attempt<3;attempt++){
  try{await page.goto(origin+url,{waitUntil:"domcontentloaded"});return}
  catch(error){if(!/interrupted by another navigation|net::ERR_ABORTED/.test(String(error))||attempt===2)throw error;await page.waitForLoadState("domcontentloaded").catch(()=>{});}
 }
}
async function settledMedia(page){
 // A lazy image inside a clipped carousel can intersect the viewport while
 // remaining ineligible for native lazy loading. Make only the screenshots'
 // visible candidates eager, equally in baseline and candidate. Never wait
 // indefinitely on decode() or document.fonts.ready during a Vite reload.
 await page.waitForFunction(()=>document.fonts.status==="loaded",null,{timeout:15000});
 await page.evaluate(()=>{
  for(const img of document.images){
   const r=img.getBoundingClientRect();
   if(r.width>0&&r.height>0&&r.top<innerHeight&&r.bottom>0&&r.left<innerWidth&&r.right>0)img.loading="eager";
  }
 });
 await page.waitForFunction(()=>[...document.images].filter(img=>{
  const r=img.getBoundingClientRect();
  return r.width>0&&r.height>0&&r.top<innerHeight&&r.bottom>0&&r.left<innerWidth&&r.right>0;
 }).every(img=>img.complete),null,{timeout:15000});
}
async function settle(page,id){
 // The bag button appears only after client-side basket restoration. Waiting
 // for SSR markup alone races the dependency optimizer and React hydration.
 await root(page,id).waitFor({state:"visible",timeout:30000});
 await bagButton(page).waitFor({state:"visible",timeout:30000});
 await settledMedia(page);
 await page.waitForFunction(id=>document.querySelectorAll('[data-storefront]').length===1&&document.querySelector('[data-storefront="'+id+'"]')!==null,id);
}
async function fingerprint(page,id){
 return page.evaluate(id=>{
  const root=document.querySelector('[data-storefront="'+id+'"]');
  const nodes=[root,...root.querySelectorAll("header,nav,h1,h2,h3,button,input,article,[data-store-card],.shop-banner-stage")].slice(0,120);
  const props=["display","position","fontFamily","fontSize","fontWeight","lineHeight","color","backgroundColor","borderRadius","padding","margin","gap","gridTemplateColumns","aspectRatio","objectFit","width","height"];
  return {overflow:document.documentElement.scrollWidth-innerWidth,nodes:nodes.map(el=>{const c=getComputedStyle(el);return {tag:el.tagName,classes:el.getAttribute("class"),values:Object.fromEntries(props.map(p=>[p,c[p]]))}})};
 },id);
}
async function measure(page,id,width,stage){
 const result=await page.evaluate(()=>{
  const viewport=document.documentElement.clientWidth;
  const root=document.querySelector("[data-storefront]");
  return {viewport,scrollWidth:document.documentElement.scrollWidth,containerType:root&&getComputedStyle(root).containerType,
   offenders:[...document.querySelectorAll("body *")].map(e=>({tag:e.tagName,cls:e.getAttribute("class"),rect:e.getBoundingClientRect().toJSON(),scrollWidth:e.scrollWidth,clientWidth:e.clientWidth})).filter(e=>e.rect.right>viewport+1||e.rect.left< -1).slice(0,100)};
 });
 geometry.push({id,width,stage,...result});save();console.log("[F02]",id,width,stage,result.scrollWidth);
 assert.equal(result.scrollWidth,width,stage+" overflow "+id+" "+width);
}
// Additional F04 proof: exercise the inherited administrative palette inside
// the existing real StorefrontPreview, then restore the context. No F02 gate
// or screenshot threshold is changed; baseline main has no F04 palette.
async function checkAdminInheritance(page,id,width,stage){
 if(baseline||process.env.F04_ADMIN_ISOLATION!=="1")return;
 const result=await page.evaluate(()=>{
  const outer=document.querySelector(".storefront-preview-viewport");
  if(!outer)throw Error("Missing real preview viewport");
  const root=document.querySelector("[data-storefront]");
  const bag=document.querySelector("dialog[open]");
  const nodes=[root,...root.querySelectorAll("header,nav,h1,h2,h3,button,input,article,[data-store-card]"),...(bag?[bag,...bag.querySelectorAll("button,input,select,h2,h3,li")]:[])].filter(Boolean);
  const props=["fontFamily","fontSize","fontWeight","lineHeight","color","backgroundColor","borderColor","borderRadius","padding","margin","gap","gridTemplateColumns","width","height"];
  const capture=()=>nodes.map(el=>{const c=getComputedStyle(el);return Object.fromEntries(props.map(p=>[p,c[p]]))});
  const before=capture(),old=outer.getAttribute("data-admin-appearance"),style=outer.getAttribute("style");
  try{
   outer.setAttribute("data-admin-appearance","tailadmin");
   outer.style.fontFamily="var(--vt-font)";
   const active=getComputedStyle(outer).getPropertyValue("--vt-blue").trim();
   if(active!=="#465fff")throw Error("TailAdmin palette not actually applied: "+active);
   const after=capture();
   return {checked:nodes.length,differences:before.flatMap((b,i)=>props.filter(p=>b[p]!==after[i][p]).map(p=>({i,property:p,before:b[p],after:after[i][p]})))};
  }finally{if(old===null)outer.removeAttribute("data-admin-appearance");else outer.setAttribute("data-admin-appearance",old);if(style===null)outer.removeAttribute("style");else outer.setAttribute("style",style);}
 });
 records.push({width,id,adminInheritance:stage,...result});save();
 assert.deepEqual(result.differences,[],"F04 admin token leak "+id+" "+width+" "+stage);
}
async function screenshot(page,name){await settledMedia(page);await page.screenshot({path:path.join(rootDir,name+".png"),animations:"disabled"});}
async function bag(page,id,width,stage,trigger){
 await trigger.click();
 const dialog=page.locator("dialog[open]");
 await dialog.waitFor({state:"visible"});
 assert.equal(await dialog.count(),1);
 if(!baseline)assert.equal(await page.locator('[data-layout-bag="'+id+'"] dialog[open]').count(),1);
 const box=await dialog.boundingBox();assert.ok(box&&box.x>=-1&&box.x+box.width<=width+1,stage+" bag outside viewport");
 await measure(page,id,width,stage);
 return dialog;
}
async function closeBag(page,dialog){
 await dialog.getByRole("button",{name:"Fechar sacola"}).click();
 await page.locator("dialog[open]").waitFor({state:"hidden"});
}
async function journey(page,id,width,preview=false){
 const prefix=preview?"preview":"public";
 console.log("[F02]",prefix,id,width,"start");
 await goto(page,preview?"/__f02_preview?layout="+id:"/loja/~"+id);
 await settle(page,id);
 const home=await fingerprint(page,id);
 await measure(page,id,width,prefix+"-home");
 if(preview)await checkAdminInheritance(page,id,width,"home");
 await screenshot(page,prefix+"-home-"+id+"-"+width);
 const dialog=await bag(page,id,width,prefix+"-empty-bag",bagButton(page));
 await closeBag(page,dialog);
 // Escape and explicit reopen use the native dialog lifecycle.
 await bag(page,id,width,prefix+"-reopen",bagButton(page));
 await page.keyboard.press("Escape");
 await page.locator("dialog[open]").waitFor({state:"hidden"});
 const product=preview?page.locator(id==="classico"?".virtual-product-photo":id==="colecoes"?".seg-photo-link":".v2-card").first():page.locator('a[href*="/produto/"]').first();
 await product.click();
 await page.locator("[data-store-detail],[data-vitrine2-product]").waitFor({state:"visible"});
 await buyButton(page).waitFor({state:"visible"});
 await measure(page,id,width,prefix+"-pdp");
 if(!baseline&&id==="vitrine2"){
  assert.equal(await page.locator('[data-layout-boundary="vitrine2"] [data-vitrine2-product]').count(),1);
  assert.equal(await page.locator(".v2-top-bars").count(),1);
  assert.equal(await page.locator('[data-layout-boundary="vitrine2"] .v2-top-bars').count(),1);
 }
 // A card click may scroll its previous document into view. The visual
 // comparison must use an identical viewport origin, rather than compare
 // translated images of the same component. Retain the raw interaction
 // viewport and measured geometry as separate evidence (not an exception).
 const rawScroll=await page.evaluate(()=>({x:scrollX,y:scrollY}));
 const rawDir=path.join(output,"raw-pdp");
 fs.mkdirSync(rawDir,{recursive:true});
 await page.screenshot({path:path.join(rawDir,prefix+"-pdp-"+id+"-"+width+".png"),animations:"disabled"});
 await page.evaluate(()=>window.scrollTo({top:0,left:0,behavior:"instant"}));
 await page.waitForFunction(()=>scrollX===0&&scrollY===0,null,{timeout:10000});
 geometry.push({id,width,stage:prefix+"-pdp-capture-origin",rawScroll,normalizedScroll:{x:0,y:0}});save();
 await measure(page,id,width,prefix+"-pdp-normalized");
 if(preview)await checkAdminInheritance(page,id,width,"pdp");
 await screenshot(page,prefix+"-pdp-"+id+"-"+width);
 const filled=await bag(page,id,width,prefix+"-filled-bag",buyButton(page));
 await filled.locator(".vs-bag-items li").first().waitFor({state:"visible"});
 if(preview)await checkAdminInheritance(page,id,width,"bag");
 await screenshot(page,prefix+"-bag-"+id+"-"+width);
 await closeBag(page,filled);
 await bag(page,id,width,prefix+"-filled-reopen",bagButton(page));
 await closeBag(page,page.locator("dialog[open]"));
 return home;
}
async function navigateSPA(page,id){
 await page.evaluate(id=>{history.pushState({},"","/loja/~"+id);window.dispatchEvent(new PopStateEvent("popstate",{state:history.state}));},id);
 await settle(page,id);
 assert.equal(await page.evaluate(()=>window.__f02Document),"unchanged","SPA must not reload document");
}
async function spa(browser,width,fresh){
 const page=await prepare(browser,width);
 try{
  await goto(page,"/loja/~classico");await settle(page,"classico");
  await page.evaluate(()=>{window.__f02Document="unchanged"});
  for(const id of ["colecoes","vitrine2","classico","vitrine2","colecoes"]){
   await navigateSPA(page,id);
   const current=await fingerprint(page,id);
   const identical=JSON.stringify(current)===JSON.stringify(fresh[id]);
   records.push({width,id,identical,direct:fresh[id],spa:current});save();
   await page.screenshot({path:path.join(output,"spa-"+id+"-"+width+".png"),animations:"disabled"});
   if(!baseline)assert.deepEqual(current,fresh[id],"Style contamination after navigation: "+id);
  }
  if(!baseline){
   for(const [owner,css] of [["classico","classico/classico.css"],["colecoes","segments/segments.css"],["vitrine2","vitrine2/home.css"]]){
    await navigateSPA(page,owner);
    const result=await page.evaluate(({owner,css})=>{
     const sheet=[...document.styleSheets].find(s=>s.ownerNode?.getAttribute?.("data-vite-dev-id")?.endsWith("/layouts/"+css));
     if(!sheet)throw Error("Owning stylesheet not loaded: "+css);
     const scope=[...sheet.cssRules].find(r=>r.cssText.startsWith("@scope")&&r.cssText.includes('data-layout-boundary="'+owner+'"'));
     if(!scope?.insertRule)throw Error("CSS scope unsupported");
     scope.insertRule('[data-storefront]{outline: 3px solid rgb(1, 2, 3);}',scope.cssRules.length);
     return getComputedStyle(document.querySelector('[data-storefront="'+owner+'"]')).outlineColor;
    },{owner,css});
    assert.equal(result,"rgb(1, 2, 3)");
    for(const id of layouts.filter(x=>x!==owner)){
     await navigateSPA(page,id);
     assert.notEqual(await root(page,id).evaluate(el=>getComputedStyle(el).outlineColor),"rgb(1, 2, 3)");
     assert.deepEqual(await fingerprint(page,id),fresh[id],owner+" stylesheet changed "+id);
    }
    // Undo the experimental rule before testing the next owning layout.
    await page.evaluate(({owner,css})=>{
     const sheet=[...document.styleSheets].find(s=>s.ownerNode?.getAttribute?.("data-vite-dev-id")?.endsWith("/layouts/"+css));
     const scope=[...sheet.cssRules].find(r=>r.cssText.startsWith("@scope")&&r.cssText.includes('data-layout-boundary="'+owner+'"'));
     scope.deleteRule(scope.cssRules.length-1);
    },{owner,css});
    records.push({width,mutationOwner:owner,isolated:true});save();
   }
  }
 }finally{await page.close()}
}
(async()=>{
 await ready();
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined});
 try{
  // Warm up all module graphs before evidence. No timing assumptions or
  // assertions are relaxed; all subsequent journeys use fresh contexts.
  const warm=await prepare(browser,1280);
  try{for(const id of layouts){
   console.log("[F02] warmup",id,"public");
   await goto(warm,"/loja/~"+id);await settle(warm,id);
   await warm.locator('a[href*="/produto/"]').first().click();await buyButton(warm).waitFor({state:"visible"});
   console.log("[F02] warmup",id,"preview");
   await goto(warm,"/__f02_preview?layout="+id);await settle(warm,id);
  }}finally{await warm.close()}
  for(const width of widths){
   const fresh={};
   for(const id of layouts){
    for(const preview of [false,true]){
     const page=await prepare(browser,width);
     try{const home=await journey(page,id,width,preview);if(!preview)fresh[id]=home;}
     catch(error){console.error("[F02]",id,width,preview,error);errors.push({width,id,preview,error:String(error)});await page.screenshot({path:path.join(output,"failure-"+id+"-"+width+"-"+preview+".png"),animations:"disabled"}).catch(()=>{});save();}
     finally{await page.close()}
    }
   }
   if(!directOnly&&layouts.every(id=>fresh[id])){
    try{await spa(browser,width,fresh)}catch(error){errors.push({width,stage:"spa",error:String(error)});save()}
   }
  }
  assert.deepEqual(errors,[],"F02 journeys failed; see errors.json");
  assert.equal(fs.readdirSync(rootDir).filter(f=>f.endsWith(".png")).length,108,"Missing before/after stages");
  if(!baseline&&!directOnly){assert.equal(records.filter(r=>r.identical===true).length,30);assert.equal(records.filter(r=>r.isolated===true).length,18);}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{save();server.kill()});
