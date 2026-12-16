const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const fs=require("node:fs/promises");
const path=require("node:path");
const axe=require("axe-core");
const out=(process.env.APPEARANCE_LOADING?"artifacts/appearance-flux":"artifacts/dashboard-flux")+"/loading";
const origin="http://127.0.0.1:4274";
const owner={id:"dashboard-flux-owner",aud:"authenticated",email:"dashboard-fixture@example.test",email_confirmed_at:"2026-12-01T10:00:00Z"};
const store={id:"00000000-0000-4000-8000-000000000031",slug:"teste-flux",owner_id:owner.id,onboarding_step:7,sales_mode:"storefront",suspended_at:null,draft:{name:"Loja Katálu"}};
const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const date=new Date(today+"T12:00:00Z");
const daily=Array.from({length:30},(_,i)=>({day:new Date(date.getTime()-(29-i)*86400000).toISOString().slice(0,10),value:10000+i*800,count:1}));
const summary={orders:38,pending:8,sold:30,revenue:daily.reduce((n,d)=>n+d.value,0),products:42,visible:36,categories:6,daily,recent:Array.from({length:6},(_,i)=>({id:"fixture-"+i,order_code:"104"+i,status:i<4?"paid":"requested",buyer:["Marina Alves","Pedro Lima","Ana Souza","Julia Gomes","Carlos Silva","João Lima"][i],total_cents:15990+i*2000,created_at:date.toISOString(),confirmed_at:null})),featured:[]};
let server,browser;const rows=[];
const panel="/painel?secao="+(process.env.APPEARANCE_LOADING?"configuracao":"visao-geral");
const routes=["/painel?secao=visao-geral","/painel?secao=configuracao","/painel?secao=produtos","/painel?secao=categorias","/painel?secao=pedidos","/painel?secao=clientes","/painel?secao=faturamento","/painel?secao=estoque","/painel?secao=importar","/painel?secao=compras","/painel?secao=contas-pagar","/painel?secao=catalogo-config","/painel?secao=loja-config","/painel?secao=loja-integracoes","/painel?secao=loja-frete","/painel?secao=marketplaces","/painel?secao=marketing","/painel?secao=dominio","/painel?secao=previa","/painel?secao=configurar-loja","/control","/conta","/onboarding","/acesso","/confirmar-email","/recuperar-senha","/revenda","/revenda-entrada"];
const finalSelector=process.env.APPEARANCE_LOADING?".sc-editor .pt-page-title":"a.pt-dashboard-metric";
async function install(page){
 await page.addInitScript(user=>{
  localStorage.setItem("sb-vitrina-test-auth-token",JSON.stringify({access_token:"test-token",token_type:"bearer",refresh_token:"test",expires_at:Math.floor(Date.now()/1000)+3600,user}));
  window.__loadingFrames={samples:0,boot:0,styled:0,raw:[],shell:0};
  const sample=()=>{const f=window.__loadingFrames;f.samples++;
   const boot=document.querySelector("[data-admin-boot]");
   if(boot&&boot.getClientRects().length){f.boot++;const s=getComputedStyle(boot),line=boot.querySelector(".pt-boot-line"),ls=line&&getComputedStyle(line);if(s.display==="grid"&&ls?.display==="block"&&parseFloat(ls.height)>0&&ls.backgroundColor!=="rgba(0, 0, 0, 0)"&&s.fontFamily.includes("Inter"))f.styled++;else f.raw.push({t:performance.now(),reason:"unstyled boot",display:s.display,font:s.fontFamily,lineDisplay:ls?.display,lineBackground:ls?.backgroundColor,...(f.raw.length===0?{sheets:[...document.styleSheets].map(sheet=>({href:sheet.href,disabled:sheet.disabled,owner:sheet.ownerNode?.nodeName,containsBoot:(()=>{try{return [...sheet.cssRules].some(rule=>rule.cssText.includes(".pt-boot"));}catch{return false;}})()}))}:{})});}
   if(document.querySelector(".katalu-admin[data-kind=merchant]"))f.shell++;
   for(const e of document.querySelectorAll("main > p,body > p,[role=status]")){if(!e.getClientRects().length||e.children.length)continue;const text=e.textContent.trim();if(/^(Loading[.…]*|Carregando sessão[.…]*|Carregando[.…]*)$/i.test(text)&&!e.closest("[data-admin-boot],[data-admin-loading],.kd-loading,.ui-root,.access-feedback,.control-gate"))f.raw.push({t:performance.now(),reason:"raw loading text",text});}
   requestAnimationFrame(sample);
  };requestAnimationFrame(sample);
 },owner);
 await page.route("https://vitrina-test.supabase.co/**",async route=>{
  const key=new URL(route.request().url()).pathname.split("/").at(-1);
  return route.fulfill({json:({user:owner,stores:[store],subscriptions:[{store_id:store.id,status:"active",paid_until:"2099-01-01"}],control_account_allowed:true,merchant_paid_access:true,merchant_billing_locked:false,merchant_overview_summary:summary,merchant_plan_limits:{maxProducts:100,maxPhotos:6,productCount:42},products:[],orders:[],categories:[]})[key]??[]});
 });
 await page.route("**/api/**",r=>r.fulfill({status:503,json:{message:"Fixture sem backend real"}}));
}
(async()=>{
 await fs.mkdir(out,{recursive:true});
 server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4274","--strictPort"],{stdio:"inherit",env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"}});
 for(let i=0;i<150;i++){if(await fetch(origin).then(r=>r.ok,()=>false))break;if(i===149)throw Error("Vite não iniciou");await new Promise(r=>setTimeout(r,200));}
 browser=await chromium.launch({headless:true});
 for(const route of routes){const html=await fetch(origin+route).then(r=>r.text());const head=html.indexOf("data-admin-critical"),boot=html.indexOf("data-admin-boot");assert.ok(head>=0&&boot>head,"SSR critical style must precede pending markup: "+route);rows.push({route,ssr:true});}
 for(const width of [390,1358]){
  const noJs=await browser.newContext({viewport:{width,height:900},javaScriptEnabled:false});
  try{const page=await noJs.newPage();await page.goto(origin+panel,{waitUntil:"load"});const boot=page.locator("[data-admin-boot]");await boot.waitFor();await page.screenshot({path:path.join(out,width+"-ssr-first.png")});const style=await boot.evaluate(e=>({display:getComputedStyle(e).display,font:getComputedStyle(e).fontFamily,line:getComputedStyle(e.querySelector(".pt-boot-line")).backgroundColor,links:[...document.querySelectorAll("link[data-admin-critical]")].map(l=>({href:l.href,loaded:!!l.sheet,blocking:l.getAttribute("blocking"),resource:performance.getEntriesByName(l.href).map(r=>({end:r.responseEnd,start:r.startTime}))})),paint:performance.getEntriesByType("paint").map(r=>({name:r.name,start:r.startTime}))}));console.log("SSR_FIRST_FRAME",width,JSON.stringify(style));rows.push({width,mode:"javascript disabled",style});assert.equal(style.links.length,2);assert.ok(style.links.every(l=>l.loaded&&l.blocking==="render"));assert.equal(style.display,"grid");assert.match(style.font,/Inter/);assert.notEqual(style.line,"rgba(0, 0, 0, 0)");const firstPaint=style.paint.find(r=>r.name==="first-contentful-paint");assert.ok(firstPaint,"first contentful paint recorded");assert.ok(style.links.every(l=>l.resource.every(r=>r.end<=firstPaint.start+1)),"critical CSS finished before first contentful paint");}finally{await noJs.close();}
  const ctx=await browser.newContext({viewport:{width,height:900},recordVideo:{dir:path.resolve(out,"video"),size:{width,height:900}}});
  try{const page=await ctx.newPage();await install(page);const cdp=await ctx.newCDPSession(page);await cdp.send("Network.enable");await cdp.send("Network.setCacheDisabled",{cacheDisabled:true});await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:80,downloadThroughput:1500000,uploadThroughput:750000});
   for(const mode of ["cold-slow","normal-reload","forced-reload"]){
    if(mode==="cold-slow")await page.goto(origin+panel,{waitUntil:"commit"});else if(mode==="normal-reload"){await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});await cdp.send("Network.setCacheDisabled",{cacheDisabled:false});await page.reload({waitUntil:"commit"});}else{await cdp.send("Network.setCacheDisabled",{cacheDisabled:true});await cdp.send("Network.clearBrowserCache");await page.reload({waitUntil:"commit"});}
    await page.locator(finalSelector).first().waitFor({timeout:90000});await page.evaluate(()=>document.fonts.ready);await page.waitForFunction(()=>window.__loadingFrames.shell>0);
    const frames=await page.evaluate(()=>{const f=window.__loadingFrames;const paint=performance.getEntriesByName("first-contentful-paint")[0]?.startTime;const links=[...document.querySelectorAll("link[data-admin-critical]")].map(l=>({loaded:!!l.sheet,blocking:l.getAttribute("blocking"),resources:performance.getEntriesByName(l.href).map(r=>({end:r.responseEnd,start:r.startTime}))}));return {...f,paint,links,rawAfterPaint:f.raw.filter(r=>paint===undefined||r.t>=paint)};});await page.screenshot({path:path.join(out,width+"-"+mode+"-ready.png")});rows.push({width,mode,frames});console.log("LOADING_FRAME_METRICS",width,mode,JSON.stringify(frames));assert.ok(frames.samples>0&&frames.paint!==undefined);assert.ok(frames.links.length===2&&frames.links.every(l=>l.loaded&&l.blocking==="render"&&l.resources.some(r=>r.end<=frames.paint+1)),"initial critical CSS resource before FCP");assert.deepEqual(frames.rawAfterPaint,[],mode+" "+width);assert.ok(frames.shell>0);
   }
   if(!process.env.APPEARANCE_LOADING){
    await page.evaluate(()=>window.__shell=document.querySelector(".katalu-admin[data-kind=merchant]"));await page.getByRole("link",{name:/^Produtos 42/}).click();await page.getByRole("heading",{name:"Produtos",exact:true}).first().waitFor();assert.ok(await page.evaluate(()=>window.__shell===document.querySelector(".katalu-admin[data-kind=merchant]")));await page.goBack();await page.locator(finalSelector).first().waitFor();assert.ok(await page.evaluate(()=>window.__shell===document.querySelector(".katalu-admin[data-kind=merchant]")));rows.push({width,mode:"SPA",preservedShell:true});
   }
  }finally{await ctx.close();}
 }
 console.log("ADMIN_LOADING_REPORT",JSON.stringify(rows));
})().catch(e=>{console.error("ADMIN_LOADING_FAILURE",e);process.exitCode=1;}).finally(async()=>{await fs.writeFile(path.join(out,"loading-report.json"),JSON.stringify(rows,null,2));await browser?.close();server?.kill();});
