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
  readyState:document.readyState,fonts:document.fonts.status,time:performance.now(),
  styles:[...document.styleSheets].map(s=>({href:s.href,vite:s.ownerNode?.getAttribute?.("data-vite-dev-id"),disabled:s.disabled})),
  layout:[...document.querySelectorAll(".vs-page,.v2-shell,.v2-product-view,.v2-product-header,.v2-product-content,.v2-product-layout,.v2-product-gallery,.v2-product-photo,.v2-product-purchase,.store-footer-v2")].map(info),
  animations:document.getAnimations().map(a=>({state:a.playState,target:a.effect?.target?.getAttribute("class")})),
  images:[...document.images].filter(e=>e.closest("[data-vitrine2-product]")).map(info),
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
   const response=await page.goto(origin,{waitUntil:"domcontentloaded"});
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
 async function journey(page,record,warm){
  const v2=page.locator('[data-storefront="vitrine2"]');
  if(warm){
   await page.getByRole("link",{name:"Voltar à vitrine",exact:true}).click();
  }else{
   if(record.pair%2===0){
    for(const slug of ["classico","colecoes"]){
     await page.goto(origin+"/loja/~"+slug);
     await page.locator('[data-storefront="'+slug+'"]').waitFor();
    }
   }
   await page.goto(origin+"/loja/~vitrine2");
  }
  const card=v2.locator("a.v2-card").first();
  await card.waitFor();
  const name=await card.locator(".v2-name").innerText();
  const home=await page.evaluate(()=>({width:document.documentElement.scrollWidth,time:performance.now(),doc:performance.timeOrigin}));
  record.home=home;
  assert.equal(home.width,width,"Home overflow");
  await page.evaluate(()=>{
   window.__f02OverflowFrames=[];
   window.__f02OverflowObserve=true;
   const sample=()=>{
    if(!window.__f02OverflowObserve)return;
    if(document.querySelector("[data-vitrine2-product]")){
     const w=document.documentElement.scrollWidth;
     const frames=window.__f02OverflowFrames;
     if(frames.length===0||frames.at(-1).width!==w){
      frames.push({width:w,time:performance.now(),fonts:document.fonts.status,
       nodes:w>innerWidth?[...document.querySelectorAll("body *")].filter(e=>e.getBoundingClientRect().right>innerWidth).map(e=>({tag:e.tagName,cls:e.getAttribute("class"),right:e.getBoundingClientRect().right})):[]});
     }
    }
    requestAnimationFrame(sample);
   };
   requestAnimationFrame(sample);
  });
  await card.click();
  await page.getByRole("heading",{name,exact:true}).waitFor();
  const photo=page.locator("[data-vitrine2-product] .v2-product-photo img").first();
  assert.ok(await photo.evaluate(async img=>{await img.decode();return img.naturalWidth>0;}));
  record.atOriginalGate=await originalMeasurement(page);
  // No wait before the original measurement. The later sample is diagnostic only.
  record.frames=await page.evaluate(()=>{window.__f02OverflowObserve=false;return window.__f02OverflowFrames;});
  record.documentUnchanged=home.doc===await page.evaluate(()=>performance.timeOrigin);
  record.pass=record.atOriginalGate.scrollWidth===width&&record.documentUnchanged&&
   Array.isArray(record.frames)&&record.frames.every(f=>f.width===width);
  if(!record.pass)await page.screenshot({path:path.join(output,"failure-"+record.pair+"-"+record.mode+".png"),fullPage:true}).catch(()=>{});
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
    const errors=[],requests=[];
    page.on("pageerror",e=>errors.push(String(e)));
    page.on("requestfailed",req=>requests.push({url:req.url(),error:req.failure()?.errorText}));
    try{
     for(const mode of ["cold","warm"]){
      const record={pair,mode,pass:false,priorLayouts:pair%2===0};
      records.push(record);
      try{await journey(page,record,mode==="warm");}
      catch(e){record.error=String(e);await page.screenshot({path:path.join(output,"failure-"+pair+"-"+mode+".png"),fullPage:true}).catch(()=>{});}
      finally{
       record.pageErrors=errors.splice(0);record.failedRequests=requests.splice(0);
       if(record.pageErrors.length)record.pass=false;
       save();
       console.log("F02_OVERFLOW",JSON.stringify({pair,mode,pass:record.pass,width:record.atOriginalGate?.scrollWidth,frames:record.frames?.map(f=>f.width),error:record.error,pageErrors:record.pageErrors}));
       if(record.atOriginalGate?.scrollWidth!==width)console.log("F02_OVERFLOW_GEOMETRY",JSON.stringify(record.atOriginalGate));
      }
     }
    }finally{await context.close();}
   }
   assert.equal(records.length,24);
   assert.deepEqual(records.filter(r=>!r.pass).map(r=>({pair:r.pair,mode:r.mode,width:r.atOriginalGate?.scrollWidth,error:r.error})),[],"F02 V2 overflow reproduction: every sample mandatory");
  }finally{await browser.close();}
 })().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{save();server.kill();});
}
