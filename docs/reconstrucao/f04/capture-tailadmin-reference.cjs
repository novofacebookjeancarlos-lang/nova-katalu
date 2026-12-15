/* Public reference only; read-only, no sign-in or mutation. */
const {chromium}=require("playwright");
const fs=require("node:fs"),path=require("node:path");
const origin="https://demo.tailadmin.com",output=process.env.F04_REFERENCE_OUTPUT||"artifacts/f04/reference";
const exclusions={
 "/layout-four.html":"Alternate demo shell without a Katáluu workflow; approved AdminShell is the sole navigation authority.",
 "/layout-five.html":"Alternate demo shell without a Katáluu workflow; no second shell will be implemented.",
 "/layout-six.html":"Alternate demo shell without a Katáluu workflow; no second shell will be implemented."
};
const results=[];fs.mkdirSync(output,{recursive:true});
const save=()=>fs.writeFileSync(path.join(output,"reference-inventory.json"),JSON.stringify({origin,exclusions,results},null,2));
(async()=>{
 const browser=await chromium.launch();
 try{
  const seed=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:"reduce"});
  await seed.goto(origin+"/billing",{waitUntil:"domcontentloaded",timeout:30000});
  await seed.locator("a[href]").first().waitFor();
  const paths=await seed.evaluate(()=>{
   const urls=[...document.querySelectorAll("a[href]")].map(a=>{try{return new URL(a.getAttribute("href"),location.href)}catch{return null}}).filter(u=>u&&u.origin===location.origin&&!u.hash&&!u.search&&!/\.(svg|png|jpg|webp|ico|pdf|zip|css|js|woff2?)$/i.test(u.pathname));
   return [...new Set(urls.map(u=>u.pathname))].sort();
  });
  // Full navigation inventory must not silently collapse to the Billing page.
  for(const p of ["/","/billing","/products-list","/add-product","/invoices","/transactions","/form-elements","/form-layout","/data-tables","/integrations","/pricing-tables","/dialogs","/notifications","/pagination","/signin"])if(!paths.includes(p))paths.push(p);
  fs.writeFileSync(path.join(output,"routes.json"),JSON.stringify(paths,null,2));
  await seed.close();
  const important=new Set(["/","/billing","/products-list","/add-product","/invoices","/transactions","/form-elements","/form-layout","/data-tables","/integrations","/pricing-tables","/dialogs","/notifications","/pagination","/signin"]);
  const selected=paths.filter(p=>!Object.hasOwn(exclusions,p));
  const jobs=selected.map(p=>({p,width:1440})).concat([...important].map(p=>({p,width:390})));
  const expected=jobs.length;
  const worker=async()=>{
   const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:"reduce"});
   try{for(;;){const job=jobs.shift();if(!job)return;const {p,width}=job;const record={p,width};
    try{
     await page.setViewportSize({width,height:1000});
     const response=await page.goto(origin+p,{waitUntil:"domcontentloaded",timeout:25000});
     record.http=response?.status();
     await page.waitForLoadState("load",{timeout:25000});
     await page.evaluate(()=>document.fonts.ready);
     await page.waitForFunction(()=>{
       const visible=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.display!=="none"&&s.visibility!=="hidden"&&Number(s.opacity)>0;};
       const loading=[...document.querySelectorAll('#preloader,.preloader,[x-show="!loaded"],[x-show="loading"],[data-preloader]')].some(visible);
       const cover=[...document.querySelectorAll('body *')].some(e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect();return s.position==="fixed"&&r.width>=innerWidth*.95&&r.height>=innerHeight*.95&&visible(e)&&e.contains(document.elementFromPoint(innerWidth/2,innerHeight/2))&&!e.querySelector("h1,h2,main,aside,header")&&e.querySelector("svg.animate-spin,.animate-spin,[role=progressbar]");});
       return !loading&&!cover&&[...document.querySelectorAll("h1,h2,h3")].some(visible);
     },{},{timeout:15000});
     await page.waitForTimeout(350);
     record.measure=await page.evaluate(()=>{const rect=e=>e?{width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height}:null;return{title:document.title,font:getComputedStyle(document.body).fontFamily,background:getComputedStyle(document.body).backgroundColor,sidebar:rect(document.querySelector("aside")),header:rect(document.querySelector("header")),headings:[...document.querySelectorAll("h1,h2,h3")].map(x=>x.textContent.trim()).filter(Boolean).slice(0,30),buttons:document.querySelectorAll("button").length,tables:document.querySelectorAll("table").length,forms:document.querySelectorAll("form").length};});
     record.file=(p==="/"?"dashboard":p.slice(1).replace(/[^a-zA-Z0-9_-]/g,"-"))+"-"+width+".png";
     await page.screenshot({path:path.join(output,record.file),fullPage:true,animations:"disabled",timeout:20000});
     record.ok=record.http>=200&&record.http<400;
    }catch(e){record.ok=false;record.error=String(e.message).slice(0,500)}
    results.push(record);save();console.log("REFERENCE",p,width,record.ok);
   }}finally{await page.close()}
  };
  await Promise.all([worker(),worker(),worker()]);
  if(paths.length<65||results.length!==expected||results.some(x=>!x.ok)||[...important].some(p=>[390,1440].some(width=>!results.some(x=>x.p===p&&x.width===width&&x.ok))))throw Error("Reference coverage incomplete: inspect reference-inventory.json");
 }finally{await browser.close();save()}
})().catch(e=>{console.error(e);process.exitCode=1});
