const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const fs=require("node:fs/promises");
const path=require("node:path");
const axe=require("axe-core");
const out=process.env.DASHBOARD_EVIDENCE||"artifacts/dashboard-flux";
const origin="http://127.0.0.1:4273";
const owner={id:"dashboard-flux-owner",aud:"authenticated",email:"dashboard-fixture@example.test",email_confirmed_at:"2026-12-01T10:00:00Z"};
const store={id:"00000000-0000-4000-8000-000000000031",slug:"teste-flux",owner_id:owner.id,onboarding_step:7,sales_mode:"storefront",suspended_at:null,draft:{name:"Loja Katálu"}};
const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const date=new Date(today+"T12:00:00Z");
const daily=Array.from({length:30},(_,i)=>({day:new Date(date.getTime()-(29-i)*86400000).toISOString().slice(0,10),value:10000+i*800,count:1}));
const summary={orders:38,pending:8,sold:30,revenue:daily.reduce((n,d)=>n+d.value,0),products:42,visible:36,categories:6,daily,recent:Array.from({length:6},(_,i)=>({id:"fixture-"+i,order_code:"104"+i,status:i<4?"paid":"requested",buyer:["Marina Alves","Pedro Lima","Ana Souza","Julia Gomes","Carlos Silva","João Lima"][i],total_cents:15990+i*2000,created_at:date.toISOString(),confirmed_at:null})),featured:[]};
let server,browser;const rows=[];
async function ready(){for(let i=0;i<150;i++){if(await fetch(origin).then(r=>r.ok,()=>false))return;await new Promise(r=>setTimeout(r,200));}throw Error("Servidor não iniciou");}
(async()=>{
 await fs.mkdir(out,{recursive:true});server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4273","--strictPort"],{stdio:"inherit",env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"}});await ready();browser=await chromium.launch({headless:true});
 for(const width of [360,390,768,1024,1358,1440,1920]){
  const ctx=await browser.newContext({viewport:{width,height:width===1358?1416:900},reducedMotion:width===390?"no-preference":"reduce",hasTouch:width<1024,...(width===390?{recordVideo:{dir:path.resolve(out,"video"),size:{width:390,height:900}}}:{})});
  const page=await ctx.newPage();let overviewCalls=0;const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(user=>localStorage.setItem("sb-vitrina-test-auth-token",JSON.stringify({access_token:"test-token",token_type:"bearer",refresh_token:"test",expires_at:Math.floor(Date.now()/1000)+3600,user})),owner);
  await page.route("https://vitrina-test.supabase.co/**",route=>{
   const key=new URL(route.request().url()).pathname.split("/").at(-1);
   if(key==="merchant_overview_summary")overviewCalls++;
   return route.fulfill({json:({user:owner,stores:[store],subscriptions:[{store_id:store.id,status:"active",paid_until:"2099-01-01"}],control_account_allowed:true,merchant_paid_access:true,merchant_overview_summary:summary,merchant_plan_limits:{maxProducts:100,maxPhotos:6,productCount:42},products:[],orders:[],categories:[]})[key]??[]});
  });
  await page.route("**/api/**",r=>r.fulfill({status:503,json:{message:"Fixture sem backend real"}}));
  const row={width,errors,ok:false};
  try{
   const start=Date.now();await page.goto(origin+"/painel?secao=visao-geral");const hero=page.locator(".pt-dashboard-hero");await page.locator("a.pt-dashboard-metric").first().waitFor({timeout:30000});row.renderMs=Date.now()-start;
   await page.waitForFunction(()=>Array.from(document.fonts).some(face=>face.family==="Inter"&&face.status==="loaded")&&document.fonts.check("500 14px Inter"));
   row.font=await hero.evaluate(e=>getComputedStyle(e).fontFamily);assert.match(row.font,/^"?Inter"?[, ]/);
   row.typography=await hero.evaluate(async e=>{const root=e.getRootNode();const style=s=>{const c=getComputedStyle(root.querySelector(s));return {weight:c.fontWeight,size:c.fontSize,lineHeight:c.lineHeight,tracking:c.letterSpacing,synthesis:c.fontSynthesis};};await Promise.all([400,500,600,700].map(w=>document.fonts.load(w+" 16px Inter")));const canvas=document.createElement("canvas").getContext("2d");const widths=[400,500,600,700].map(w=>{canvas.font=w+" 18px Inter";return canvas.measureText("Katálu faturamento 123456").width;});return {title:style(".pt-dashboard-title"),metric:style(".pt-metric-number"),label:style(".pt-metric-label"),description:style(".pt-dashboard-caption"),face:[...document.fonts].filter(f=>f.family==="Inter").map(f=>({weight:f.weight,status:f.status})),widths};});
   assert.equal(row.typography.title.weight,"600");assert.equal(row.typography.metric.weight,"600");assert.equal(row.typography.description.weight,"400");assert.equal(row.typography.metric.synthesis,"none");assert.ok(row.typography.face.some(f=>f.status==="loaded"&&f.weight==="100 900"));assert.ok(new Set(row.typography.widths).size===4,"Inter must render distinct real weights");
   await page.waitForFunction(()=>{const svg=document.querySelector("[data-ui-island]")?.shadowRoot?.querySelector(".pt-chart-svg");if(!svg)return false;const box=svg.getBoundingClientRect(),view=svg.viewBox.baseVal;return box.width>0&&Math.abs(box.width-view.width)<=1&&Math.abs(box.height-view.height)<=1;});
   row.axisFontPx=await page.locator(".pt-chart-axis").first().evaluate(e=>{const matrix=e.getScreenCTM();return parseFloat(getComputedStyle(e).fontSize)*Math.hypot(matrix.a,matrix.b);});assert.ok(row.axisFontPx>=11.5,"chart axis font must remain legible across viewport sizes");
   await page.evaluate(async()=>{await document.fonts.ready;const host=document.querySelector("[data-ui-island]");const root=host?.shadowRoot?.querySelector(".ui-root");if(root)await Promise.allSettled(root.getAnimations({subtree:true}).filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished));});await page.screenshot({path:path.join(out,"dashboard-"+width+".png"),fullPage:true});await page.screenshot({path:path.join(out,"viewport-"+width+".png")});
   const layout=await page.evaluate(()=>{const host=document.querySelector("[data-ui-island]"),root=host?.shadowRoot?.querySelector(".ui-root"),rect=s=>{const e=root?.querySelector(s)||document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}};return {viewport:innerWidth,document:document.documentElement.scrollWidth,root:root?.clientWidth,scroll:root?.scrollWidth,rail:rect(".ka-rail"),header:rect(".ka-mobile"),hero:rect(".pt-dashboard-hero"),chart:rect(".pt-revenue-chart"),bottom:rect("[data-shell-bottom]")};});
   row.layout=layout;if(width===360||width===390)assert.ok(layout.hero.height<=(width===360?450:430),"compact mobile hero: "+layout.hero.height);assert(layout.document<=width+1,"document overflow");assert(layout.scroll<=layout.root+1,"dashboard overflow");if(width<1024){assert.ok(layout.bottom.width>0&&layout.bottom.x>0&&layout.bottom.y+layout.bottom.height<900,"floating nav");const tabs=await page.locator("[data-shell-tab]:visible").evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect();const label=e.querySelector("span");const range=document.createRange();range.selectNodeContents(label);const rects=Array.from(range.getClientRects());return {text:label.textContent,width:r.width,height:r.height,lines:new Set(rects.map(x=>Math.round(x.top))).size,fits:rects.every(x=>x.left>=r.left-1&&x.right<=r.right+1&&x.top>=r.top-1&&x.bottom<=r.bottom+1)};}));row.tabs=tabs;assert.ok(tabs.length===5&&tabs.every(t=>t.width>=44&&t.height>=44&&t.lines===1&&t.fits),"44px mobile targets and single-line labels: "+JSON.stringify(tabs));}else{assert.equal(layout.rail.width,240);assert.equal(layout.header.height,64);}assert.match(await hero.evaluate(e=>getComputedStyle(e).backgroundImage),/linear-gradient/);
   await page.addScriptTag({content:axe.source});row.axe=await page.evaluate(async()=>{const r=await axe.run({runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}});return r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}));});assert.deepEqual(row.axe,[]);
   const expectedMetrics=[["Faturamento confirmado",new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(summary.revenue/100),"30 vendas realizadas"],["Pedidos recebidos","38","8 aguardando confirmação"],["Produtos","42","36 visíveis na vitrine"],["Categorias","6","Organização do catálogo"]];
   assert.equal(await page.locator("a.pt-dashboard-metric").count(),expectedMetrics.length);
   for(const [label,value,detail] of expectedMetrics){const name=label+" "+value+" "+detail;assert.equal(await page.getByRole("link",{name,exact:true}).count(),1,"unique accessible metric: "+name);}
   const before=overviewCalls;await page.getByRole("button",{name:"30 dias",exact:true}).click();await page.getByText(/nos últimos 30 dias/).waitFor();await page.getByRole("slider",{name:"Selecionar dia do gráfico"}).focus();await page.keyboard.press("ArrowRight");assert.equal(await page.getByRole("slider",{name:"Selecionar dia do gráfico"}).inputValue(),"1");assert.equal(overviewCalls,before,"filtro gerou consulta adicional");
   await page.locator(".pt-chart-svg").scrollIntoViewIfNeeded();
   const chartPoint=await page.locator(".pt-chart-svg").evaluate(e=>{const m=e.getScreenCTM(),line=e.querySelector("polyline");if(!m||!line)throw Error("missing chart geometry");const p=new DOMPoint(line.points.getItem(4).x,e.viewBox.baseVal.height/2).matrixTransform(m);return{x:p.x,y:p.y};});
   if(width<1024)await page.touchscreen.tap(chartPoint.x,chartPoint.y);else await page.mouse.click(chartPoint.x,chartPoint.y);
   assert.equal(await page.getByRole("slider",{name:"Selecionar dia do gráfico"}).inputValue(),"4","chart pointer selects real date");
   assert.equal(overviewCalls,before,"chart pointer generated a query");
   await page.getByRole("button",{name:"7 dias",exact:true}).click();await page.getByText(/nos últimos 7 dias/).waitFor();
   if(width<1024){await page.getByRole("button",{name:"Mais opções"}).click();await page.getByRole("dialog",{name:"Navegação da loja"}).waitFor();await page.screenshot({path:path.join(out,"sheet-"+width+".png")});await page.keyboard.press("Escape");await page.getByRole("dialog",{name:"Navegação da loja"}).waitFor({state:"hidden"});assert.equal(await page.getByRole("button",{name:"Mais opções"}).evaluate(e=>document.activeElement===e),true,"sheet returns focus to opener");}
   await page.getByRole("link",{name:/^Produtos 42/}).click();await page.getByRole("heading",{name:"Produtos",exact:true}).first().waitFor();assert.equal(await page.locator(".pt-dashboard-hero").count(),0);
   await page.goBack();await hero.waitFor();assert.equal(await page.locator(".katalu-admin[data-kind=merchant]").count(),1);assert.deepEqual(errors,[]);
   row.overviewCalls=overviewCalls;row.ok=true;
  }catch(e){row.error=String(e.stack||e);console.error("DASHBOARD_FAILURE",width,row.error);}finally{rows.push(row);await fs.writeFile(path.join(out,"report.json"),JSON.stringify(rows,null,2));await ctx.close();}
 }
 console.log("DASHBOARD_REPORT",JSON.stringify(rows));if(rows.some(r=>!r.ok)||rows.length!==7)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();server?.kill();});
