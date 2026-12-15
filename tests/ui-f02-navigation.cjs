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
const records=[];
fs.mkdirSync(output,{recursive:true});
async function ready(){
 for(let i=0;i<160;i++){if(await fetch(origin).then(r=>r.ok,()=>false))return;if(server.exitCode!==null)break;await new Promise(r=>setTimeout(r,250))}
 throw Error("Vite indisponível");
}
async function prepare(browser,width){
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
 await page.route("https://vitrina-test.supabase.co/**",r=>r.fulfill({json:[]}));
 return page;
}
async function settle(page,id){
 await page.locator('[data-storefront="'+id+'"]').waitFor({timeout:20000});
 await page.waitForLoadState("load");
 await page.waitForTimeout(350);
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images).filter(i=>i.getBoundingClientRect().top<innerHeight).map(i=>i.decode().catch(()=>{})))});
 assert.equal(await page.locator("[data-storefront]").count(),1);
}
async function fingerprint(page,id){
 return page.evaluate(id=>{
  const root=document.querySelector('[data-storefront="'+id+'"]');
  const nodes=[root,...root.querySelectorAll("header,nav,h1,h2,h3,button,input,article,[data-store-card],.shop-banner-stage")].slice(0,120);
  const props=["display","position","fontFamily","fontSize","fontWeight","lineHeight","color","backgroundColor","borderRadius","padding","margin","gap","gridTemplateColumns","aspectRatio","objectFit","width","height"];
  return {overflow:document.documentElement.scrollWidth-innerWidth,nodes:nodes.map(el=>{const c=getComputedStyle(el);return {tag:el.tagName,classes:el.getAttribute("class"),values:Object.fromEntries(props.map(p=>[p,c[p]]))}})};
 },id);
}
(async()=>{
 await ready();
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined});
 try{
  for(const width of widths){
   const fresh={};
   for(const id of layouts){
    const page=await prepare(browser,width);
    await page.goto(origin+"/loja/~"+id,{waitUntil:"load"});
    await settle(page,id);
    fresh[id]=await fingerprint(page,id);
    fs.mkdirSync(path.join(output,"direct"),{recursive:true});
    await page.screenshot({path:path.join(output,"direct",id+"-"+width+".png"),animations:"disabled"});
    await page.close();
   }
   if(directOnly)continue;
   const page=await prepare(browser,width);
   await page.goto(origin+"/loja/~classico",{waitUntil:"load"});
   await settle(page,"classico");
   await page.evaluate(()=>{window.__f02Document="unchanged"});
   for(const id of ["colecoes","vitrine2","classico","vitrine2","colecoes"]){
    // Browser history is observed by the actual TanStack router; never fall back to goto.
    await page.evaluate(id=>{history.pushState({}, "", "/loja/~"+id);},id);
    try{await page.locator('[data-storefront="'+id+'"]').waitFor({timeout:4000})}catch{await page.evaluate(()=>window.dispatchEvent(new PopStateEvent("popstate",{state:history.state})));}
    await settle(page,id);
    assert.equal(await page.evaluate(()=>window.__f02Document),"unchanged","SPA must not reload document");
    const current=await fingerprint(page,id);
    const identical=JSON.stringify(current)===JSON.stringify(fresh[id]);
    records.push({width,id,identical,direct:fresh[id],spa:current});
    fs.writeFileSync(path.join(output,"navigation.json"),JSON.stringify(records,null,2));
    await page.screenshot({path:path.join(output,"spa-"+id+"-"+width+".png"),animations:"disabled"});
    if(!baseline&&!identical)console.error("Style mismatch:",id,width);
   }
   await page.close();
  }
  if(!baseline)assert.ok(records.every(x=>x.identical),"Styles changed after SPA navigation; see navigation.json");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{fs.writeFileSync(path.join(output,"navigation.json"),JSON.stringify(records,null,2));server.kill()});
