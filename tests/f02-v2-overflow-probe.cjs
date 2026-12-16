const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const fs=require("node:fs");
const path=require("node:path");
const origin="http://127.0.0.1:4298";
const output=process.env.F02_OVERFLOW_OUTPUT||"artifacts/f02/overflow";
const width=390;
const records=[];
function save(){fs.writeFileSync(path.join(output,"repetitions.json"),JSON.stringify(records,null,2));}

// Called in the same evaluation as the strict original width measurement.
// Capture before any screenshot, wait, font readiness or scroll correction.
function geometry(expected){
 const root=document.documentElement, measured=root.scrollWidth;
 if(expected!==undefined&&measured===expected)return {scrollWidth:measured};
 const info=e=>{
  const r=e.getBoundingClientRect(),c=getComputedStyle(e);
  return {tag:e.tagName,cls:e.getAttribute("class"),id:e.id,
   rect:r.toJSON(),scrollWidth:e.scrollWidth,clientWidth:e.clientWidth,
   display:c.display,position:c.position,overflowX:c.overflowX,
   width:c.width,minWidth:c.minWidth,maxWidth:c.maxWidth,
   grid:c.gridTemplateColumns,containerType:c.containerType,boxSizing:c.boxSizing,
   font:c.fontFamily,transform:c.transform,
   ...(e instanceof HTMLImageElement?{naturalWidth:e.naturalWidth,naturalHeight:e.naturalHeight,complete:e.complete,src:e.currentSrc}: {})};
 };
 const nodes=[...document.querySelectorAll("body *")];
 const offenders=nodes.filter(e=>{
  const r=e.getBoundingClientRect();
  return r.width>0&&(r.right>root.clientWidth||r.left<0||e.scrollWidth>e.clientWidth+1);
 }).map(e=>({element:info(e),ancestors:[...function*(){for(let p=e.parentElement;p;p=p.parentElement)yield p;}()].map(info)}));
 return {scrollWidth:measured,viewport:root.clientWidth,innerWidth,scrollX,scrollY,url:location.href,
  readyState:document.readyState,fonts:document.fonts.status,time:performance.now(),doc:performance.timeOrigin,
  globalReset:getComputedStyle(document.body).margin,ownerContainer:document.querySelector(".v2-home")&&getComputedStyle(document.querySelector(".v2-home")).containerType,
  styleLinks:[...document.querySelectorAll('link[rel="stylesheet"]')].map(l=>({href:l.href,loaded:!!l.sheet})),
  styles:[...document.styleSheets].map(s=>({href:s.href,vite:s.ownerNode?.getAttribute?.("data-vite-dev-id"),disabled:s.disabled})),
  layout:[...document.querySelectorAll(".vs-page,.v2-shell,.v2-home,.v2-header,.v2-card,.v2-rail,.v2-product-view,.v2-product-header,.v2-product-content,.v2-product-layout,.v2-product-gallery,.v2-product-photo,.v2-product-purchase,.store-footer-v2")].map(info),
  animations:document.getAnimations().map(a=>({state:a.playState,target:a.effect?.target?.getAttribute("class")})),
  images:[...document.images].filter(e=>e.closest("[data-layout-boundary=\"vitrine2\"]")).map(info),
  offenders};
}
async function originalMeasurement(page,expected){
 return page.evaluate(geometry,expected);
}
module.exports={originalMeasurement};

if(require.main===module){
 fs.mkdirSync(output,{recursive:true});
 const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4298","--strictPort"],{
  env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"inherit"
 });
 async function ready(){
  for(let i=0;i<160;i++){if(await fetch(origin).then(r=>r.ok,()=>false))return;if(server.exitCode!==null)break;await new Promise(r=>setTimeout(r,250));}
  throw Error("Vite indisponível");
 }
 // Fail fast on test infrastructure; do not count network errors as geometry samples.
 async function verifyNetwork(browser){
  const page=await browser.newPage({viewport:{width,height:900}});
  try{
   const response=await page.goto(origin+"/brand/katalu-horizontal-white.webp",{waitUntil:"domcontentloaded"});
   assert.ok(response?.ok(),"Chromium cannot access exact loopback origin");
   const blocked=await page.evaluate(async()=>{
    try{await fetch("https://vitrina-test.supabase.co/",{mode:"no-cors"});return false;}
    catch{return true;}
   });
   assert.equal(blocked,true,"External fixture origin must remain unreachable");
   console.log("F02_NETWORK_PREFLIGHT",JSON.stringify({loopback:response.status(),externalBlocked:blocked}));
  }finally{await page.close();}
 }
 // Use the actual owner CSS with no Tailwind/preflight/global reset. The
 // browser's default content-box and body margin reproduce the logged state.
 async function verifyOfferWithoutReset(browser){
  const page=await browser.newPage({viewport:{width,height:900}});
  try{
   const detail=fs.readFileSync(path.join(__dirname,"../src/features/storefront/layouts/vitrine2/detail.css"),"utf8");
   await page.setContent('<!doctype html><html><head><style>'+detail+'</style></head><body><main data-layout-boundary="vitrine2"><div class="v2-product-view"><div class="v2-product-content"><article class="v2-product-layout"><section class="v2-product-purchase"><div class="v2-product-prices"><div class="v2-product-offer-strip"><span class="v2-product-offer-icon">%</span><span class="v2-product-offer-copy"><strong>20% OFF</strong><small>Oferta aplicada no preço deste produto</small></span><span class="v2-product-offer-savings"><small>Você economiza</small><strong>R$ 100,00</strong></span></div></div></section></article></div></div></main></body></html>');
   const read=()=>page.locator(".v2-product-offer-strip").evaluate(e=>{
    const r=e.getBoundingClientRect(),parent=e.parentElement.getBoundingClientRect(),c=getComputedStyle(e);
    return {width:r.width,parentWidth:parent.width,boxSizing:c.boxSizing,overflowX:c.overflowX,scrollWidth:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth};
   });
   const fixed=await read();
   assert.equal(fixed.parentWidth,342);
   assert.equal(fixed.width,fixed.parentWidth);
   assert.equal(fixed.boxSizing,"border-box");
   assert.equal(fixed.scrollWidth,fixed.viewport);
   assert.equal(fixed.overflowX,"visible");
   // Counterfactual: restore precisely the box model captured in job
   // 152412724199, without changing any other CSS or the DOM.
   await page.locator(".v2-product-offer-strip").evaluate(e=>e.style.boxSizing="content-box");
   const old=await read();
   assert.equal(old.width,376);
   assert.equal(old.parentWidth,342);
   assert.equal(old.scrollWidth,400);
   await page.locator(".v2-product-offer-strip").evaluate(e=>e.style.removeProperty("box-sizing"));
   assert.deepEqual(await read(),fixed);
   fs.writeFileSync(path.join(output,"offer-without-reset.json"),JSON.stringify({old,fixed},null,2));
   console.log("F02_OFFER_CAUSAL_CONTROL",JSON.stringify({old,fixed}));
  }finally{await page.close();}
 }
 // Observer lives in every document, including the initial SSR stream and
 // any document replaced by the Vite optimizer. Node owns the evidence.
 async function observe(page,events,browserEvents){
  await page.exposeBinding("__f02BrowserEvent",({frame},sample)=>{if(frame===page.mainFrame())browserEvents.push(sample);});
  await page.exposeBinding("__f02Report",({frame},sample)=>{if(frame===page.mainFrame())events.push(sample);});
  await page.addInitScript(()=>{
   // Observe without preventDefault: every original pageerror remains a hard failure.
   window.addEventListener("unhandledrejection",e=>{
    const reason=e.reason,target=reason?.target;
    window.__f02BrowserEvent({kind:"unhandledrejection",type:reason?.constructor?.name??null,message:reason?.message??String(reason),stack:reason?.stack??null,target:target?.tagName??null,href:target?.href??null,time:performance.now(),doc:performance.timeOrigin}).catch(()=>{});
   });
   let previous="";
   function sample(){
    const home=document.querySelector(".v2-home"),pdp=document.querySelector("[data-vitrine2-product]");
    const surface=pdp?"pdp":home?"home":null;
    if(!surface||!document.body||!(pdp||home).getBoundingClientRect().width)return null;
    const root=document.documentElement,width=root.scrollWidth;
    const value={surface,width,doc:performance.timeOrigin,time:performance.now(),
     fonts:document.fonts.status,readyState:document.readyState,
     bodyMargin:getComputedStyle(document.body).margin,
     container:home?getComputedStyle(home).containerType:null,
     styles:[...document.styleSheets].map(s=>s.href||s.ownerNode?.getAttribute?.("data-vite-dev-id")||"inline"),
     links:[...document.querySelectorAll('link[rel="stylesheet"]')].map(l=>({href:l.href,loaded:!!l.sheet}))};
    const signature=JSON.stringify([surface,width,value.bodyMargin,value.container,value.styles,value.links,value.fonts]);
    if(signature!==previous){
     previous=signature;
     if(width>root.clientWidth)value.offenders=[...document.querySelectorAll("body *")].filter(e=>{
      const r=e.getBoundingClientRect();return r.width>0&&(r.right>root.clientWidth||r.left<0||e.scrollWidth>e.clientWidth+1);
     }).map(e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return {tag:e.tagName,cls:e.getAttribute("class"),right:r.right,left:r.left,width:r.width,scrollWidth:e.scrollWidth,clientWidth:e.clientWidth,display:c.display,boxSizing:c.boxSizing,overflowX:c.overflowX,naturalWidth:e.naturalWidth,src:e.currentSrc,parent:e.parentElement?.getAttribute("class")};});
     window.__f02Report(value).catch(()=>{});
    }
    return value;
   }
   window.__f02Sample=sample;
   const loop=()=>{sample();requestAnimationFrame(loop);};
   requestAnimationFrame(loop);
  });
 }
 async function hydration(page){
  // This button appears only after client-side basket restoration. Do not
  // click a server-rendered Link before React has attached its SPA handler.
  await page.getByRole("button",{name:/Abrir sacola|Abrir carrinho|Minha sacola|Sacola, /i}).first().waitFor({state:"visible"});
 }
 async function journey(page,record,warm,events){
  const v2=page.locator('[data-storefront="vitrine2"]');
  if(warm){
   await page.getByRole("link",{name:"Voltar à vitrine",exact:true}).click();
  }else{
   await page.goto(origin+"/loja/~vitrine2");
  }
  const card=v2.locator("a.v2-card").first();
  await card.waitFor();
  // Original measurement, before waiting for hydration or fonts. Retain
  // full geometry on both home and PDP even if either is failing.
  try{record.home=await originalMeasurement(page);}
  catch(e){
   if(!/Execution context was destroyed|Cannot find context/.test(String(e)))throw e;
   const first=events.slice(record.eventStart).find(f=>f.surface==="home");
   if(!first)throw e;
   record.home={scrollWidth:first.width,doc:first.doc,source:"persistent-pre-reload-frame",frame:first};
   record.initialDocumentReload=String(e);
  }
  record.homeFrame=events.slice(record.eventStart).find(f=>f.surface==="home");
  if(record.home.scrollWidth!==width)console.log("F02_HOME_OVERFLOW",JSON.stringify(record.home));
  await hydration(page);
  const name=await card.locator(".v2-name").innerText();
  record.beforeClick=await page.evaluate(()=>({doc:performance.timeOrigin,frame:window.__f02Sample?.()}));
  await card.click();
  await page.getByRole("heading",{name,exact:true}).waitFor();
  const photo=page.locator("[data-vitrine2-product] .v2-product-photo img").first();
  assert.ok(await photo.evaluate(async img=>{await img.decode();return img.naturalWidth>0;}));
  record.atOriginalGate=await originalMeasurement(page);
  record.pdpFrame=await page.evaluate(()=>window.__f02Sample?.());
  record.documentUnchanged=record.beforeClick.doc===record.atOriginalGate.doc;
  // Finish hydration for the return journey, but never replace a failing
  // measurement with a later one. No arbitrary waits or retries.
  await hydration(page);
  record.afterHydration=await page.evaluate(()=>window.__f02Sample?.());
  const sampled=events.slice(record.eventStart);
  // Direct samples guarantee evidence even if no rAF occurred between the
  // original gate and the next Playwright command.
  record.frames=[...sampled,record.homeFrame,record.beforeClick.frame,record.pdpFrame,record.afterHydration].filter(Boolean);
  record.pass=record.home.scrollWidth===width&&record.atOriginalGate.scrollWidth===width&&record.documentUnchanged&&
   record.frames.some(f=>f.surface==="home")&&record.frames.some(f=>f.surface==="pdp")&&record.frames.every(f=>f.width===width);
  record.reasons=[
   ...(record.home.scrollWidth!==width?["home-width"]:[]),
   ...(record.atOriginalGate.scrollWidth!==width?["pdp-width"]:[]),
   ...(!record.documentUnchanged?["document-replaced-after-hydration"]:[]),
   ...(!record.frames.some(f=>f.surface==="home")||!record.frames.some(f=>f.surface==="pdp")?["missing-surface-sample"]:[]),
   ...(record.frames.some(f=>f.width!==width)?["transient-width"]:[])];
  if(!record.pass)await page.screenshot({path:path.join(output,"failure-"+record.pair+"-"+record.mode+".png"),fullPage:true}).catch(()=>{});
 }
 // Separate SSR proof after the cold/warm matrix so it cannot warm the
 // first cold sample. Block external JS modules, not inline React stream
 // instructions or CSS. Initial markup must be correctly styled on its own.
 async function verifySSR(browser){
  const page=await browser.newPage({viewport:{width,height:900}});
  try{
   await page.route("**/*",r=>r.request().resourceType()==="script"?r.abort():r.continue());
   await page.goto(origin+"/loja/~vitrine2");
   await page.locator(".v2-home .v2-card").first().waitFor();
   const home=await originalMeasurement(page);
   fs.writeFileSync(path.join(output,"ssr-before-hydration.json"),JSON.stringify(home,null,2));
   assert.equal(home.scrollWidth,width);
   assert.equal(home.ownerContainer,"inline-size","V2 home CSS must be present before client hydration");
   assert.equal(await page.locator(".v2-home").evaluate(e=>getComputedStyle(e).boxSizing),"border-box");
   console.log("F02_SSR_WITHOUT_CLIENT_MODULES",JSON.stringify({width:home.scrollWidth,container:home.ownerContainer,styles:home.styles,bodyMargin:home.globalReset}));
   // Counterfactual on the actual server HTML, not synthetic markup. Isolate
   // global and manifest CSS independently, capture the first geometry of
   // each state, then restore both. These states are diagnostic, never
   // substitutes for original gate measurements.
   const sheets=await page.evaluate(()=>[...document.styleSheets].map((s,i)=>({i,href:s.href,disabled:s.disabled})));
   const global=sheets.find(s=>s.href?.endsWith("/src/styles.css"));
   const owner=sheets.find(s=>s.href?.includes("/@tanstack-start/styles.css"));
   assert.ok(global&&owner,"Expected separate global and route stylesheet in Vite dev SSR");
   const toggle=async(disableGlobal,disableOwner)=>page.evaluate(({g,o,disableGlobal,disableOwner})=>{
    document.styleSheets[g].disabled=disableGlobal;
    document.styleSheets[o].disabled=disableOwner;
   },{g:global.i,o:owner.i,disableGlobal,disableOwner});
   const control={initial:home};
   try{
    await toggle(true,false);control.ownerOnly=await originalMeasurement(page);
    await toggle(false,true);control.globalOnly=await originalMeasurement(page);
    await toggle(true,true);control.neither=await originalMeasurement(page);
    assert.equal(control.neither.scrollWidth,width,"HTML must fit even with both stylesheets absent");
    const logo=page.locator(".store-made-with img");
    assert.equal(await logo.getAttribute("width"),"112");
    await logo.evaluate(async img=>{await img.decode();img.removeAttribute("width");});
    try{
     control.legacyLogo=await originalMeasurement(page);
     assert.equal(control.legacyLogo.scrollWidth,648,"Restore exact historical 640px intrinsic image + 8px UA margin");
     assert.ok(control.legacyLogo.offenders.some(x=>x.element.tag==="IMG"&&x.element.naturalWidth===640&&x.element.rect.right===648&&x.element.src?.endsWith("/brand/katalu-horizontal-white.webp")));
    }finally{await logo.evaluate(img=>img.setAttribute("width","112"));}
    control.htmlRestored=await originalMeasurement(page);
    assert.equal(control.htmlRestored.scrollWidth,width);
   }finally{await toggle(global.disabled,owner.disabled);}
   control.restored=await originalMeasurement(page);
   fs.writeFileSync(path.join(output,"ssr-css-counterfactual.json"),JSON.stringify(control,null,2));
   assert.equal(control.restored.scrollWidth,width);
   assert.equal(control.restored.ownerContainer,"inline-size");
   console.log("F02_SSR_CSS_CONTROL",JSON.stringify(Object.fromEntries(Object.entries(control).map(([k,v])=>[k,{width:v.scrollWidth,bodyMargin:v.globalReset,ownerContainer:v.ownerContainer,offenders:v.offenders?.filter(x=>x.element.rect.right>width).map(x=>({cls:x.element.cls,tag:x.element.tag,right:x.element.rect.right,naturalWidth:x.element.naturalWidth,src:x.element.src})).slice(0,30)}]))));

  }finally{await page.close();}
 }

 (async()=>{
  await ready();
  // Fresh context per pair; warm leg reuses the same document and already
  // loaded CSS/modules/assets. Chromium HTTP cache stays enabled: no Playwright routing.
  // The resolver wildcard also matches IPv4 literals: exclude the exact loopback first.
  const browser=await chromium.launch({args:["--no-proxy-server","--host-resolver-rules=EXCLUDE 127.0.0.1, EXCLUDE localhost, MAP * ~NOTFOUND"]});
  try{
   await verifyNetwork(browser);
   await verifyOfferWithoutReset(browser);
   for(let pair=1;pair<=12;pair++){
    const context=await browser.newContext({viewport:{width,height:900}});
    const page=await context.newPage();
    const errors=[],requests=[],events=[],priorPages=[],browserEvents=[];
    await observe(page,events,browserEvents);
    page.on("pageerror",e=>errors.push({message:String(e),stack:e.stack||null,url:page.url()}));
    page.on("requestfailed",req=>requests.push({url:req.url(),error:req.failure()?.errorText}));
    try{
     // Keep the prior layouts alive in separate documents within the same
     // browser context/cache; no bootstrap is canceled to start the cold V2.
     if(pair%2===0){
      for(const slug of ["classico","colecoes"]){
       const prior=await context.newPage();priorPages.push(prior);
       prior.on("pageerror",e=>errors.push({message:String(e),stack:e.stack||null,url:prior.url()}));
       prior.on("requestfailed",req=>requests.push({url:req.url(),error:req.failure()?.errorText}));
       await prior.goto(origin+"/loja/~"+slug);
       await prior.locator('[data-storefront="'+slug+'"]').waitFor();
       await hydration(prior);
       await prior.evaluate(()=>document.fonts.ready);
      }
      await page.bringToFront();
     }
     for(const mode of ["cold","warm"]){
      const record={pair,mode,pass:false,priorLayouts:pair%2===0,eventStart:events.length};
      records.push(record);
      try{
       if(mode==="warm"&&!await page.locator("[data-vitrine2-product]").count())throw Error("Cold leg did not reach PDP; warm return unavailable");
       await journey(page,record,mode==="warm",events);
      }
      catch(e){record.error=String(e);record.frames=events.slice(record.eventStart);await page.screenshot({path:path.join(output,"failure-"+pair+"-"+mode+".png"),fullPage:true}).catch(()=>{});}
      finally{
       record.pageErrors=errors.splice(0);record.failedRequests=requests.splice(0);record.browserEvents=browserEvents.splice(0);
       if(record.pageErrors.length){record.pass=false;record.reasons=[...(record.reasons||[]),"page-error"];}
       save();
       console.log("F02_OVERFLOW",JSON.stringify({pair,mode,pass:record.pass,width:record.atOriginalGate?.scrollWidth,home:record.home?.scrollWidth,frames:record.frames?.map(f=>({surface:f.surface,width:f.width,doc:f.doc})),reasons:record.reasons,documentUnchanged:record.documentUnchanged,error:record.error,pageErrors:record.pageErrors,browserEvents:record.browserEvents}));
       if(record.atOriginalGate&&record.atOriginalGate.scrollWidth!==width)console.log("F02_OVERFLOW_GEOMETRY",JSON.stringify(record.atOriginalGate));
      }
     }
    }finally{await context.close();}
   }
   await verifySSR(browser);
   assert.equal(records.length,24);
   assert.deepEqual(records.filter(r=>!r.pass).map(r=>({pair:r.pair,mode:r.mode,home:r.home?.scrollWidth,width:r.atOriginalGate?.scrollWidth,reasons:r.reasons,error:r.error})),[],"F02 V2 overflow reproduction: every sample mandatory");
  }finally{await browser.close();}
 })().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{save();server.kill();});
}
