import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const out='artifacts/production-smoke';
const sha=process.env.EXPECTED_SHA;
assert.match(sha,/^[a-f0-9]{40}$/);
const origins=['https://kataluu.com.br','https://app.kataluu.com.br','https://control.kataluu.com.br','https://demo-moda.kataluu.com.br'];
const checks=[
  {name:'landing',url:origins[0]+'/',heading:/Ofereça catálogos e lojas virtuais aos seus clientes/i},
  {name:'acesso',url:origins[1]+'/',heading:/Acesse seu painel/i},
  {name:'control',url:origins[2]+'/',heading:/Entrar no Control/i},
  {name:'demo-moda',url:origins[3]+'/',heading:/Explore as coleções/i},
  {name:'termos',url:origins[0]+'/termos',heading:/Termos/i},
  {name:'privacidade',url:origins[0]+'/privacidade',heading:/Privacidade/i}
];
await mkdir(out,{recursive:true});
const report={expectedSha:sha,health:[],screens:[]};
let browser;
try{
  for(const origin of origins){
    try{
      const res=await fetch(origin+'/api/health',{headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(15000)});
      const body=await res.json();report.health.push({origin,http:res.status,status:body.status,sha:body.release?.gitSha,ok:res.ok&&body.status==='ok'&&body.release?.gitSha===sha});
    }catch(e){report.health.push({origin,ok:false,error:String(e.message)});}
  }
  browser=await chromium.launch({headless:true});
  for(const width of [390,1440]){
    for(const check of checks){
      const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
      const page=await ctx.newPage(),errors=[],resources=[],blocked=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('response',r=>{if(r.status()>=400&&['document','stylesheet','script'].includes(r.request().resourceType()))resources.push({status:r.status(),url:new URL(r.url()).origin+new URL(r.url()).pathname});});
      // Never log query strings or submit a form, create an account or change tenant data.
      await ctx.route('**/*',route=>{
        const req=route.request(),method=req.method();
        if(!['GET','HEAD','OPTIONS'].includes(method)){
          blocked.push({method,origin:new URL(req.url()).origin});return route.abort();
        }
        return route.continue();
      });
      const row={name:check.name,width,errors,resources,blocked,ok:false};
      try{
        const res=await page.goto(check.url,{waitUntil:'domcontentloaded',timeout:30000});
        row.http=res?.status();row.finalOrigin=new URL(page.url()).origin;
        assert(origins.includes(row.finalOrigin),'redirect outside authorized hosts');
        assert(res?.ok(),'document HTTP '+row.http);
        await page.getByRole('heading',{name:check.heading}).first().waitFor({timeout:20000});
        const result=await page.evaluate(async()=>{
          await document.fonts.ready;
          return {title:document.title,body:document.body.innerText.trim().length,styles:[...document.styleSheets].length,viewport:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,errorPage:/Não foi possível carregar esta página|Página não encontrada/.test(document.body.innerText)};
        });
        row.result=result;assert(result.body>30&&result.styles>0&&!result.errorPage,'empty, unstyled or error page');
        if(check.name==='demo-moda'){
          row.layout=await page.evaluate(()=>{
            const header=document.querySelector('.seg-header-inner'),nav=document.querySelector('.seg-nav > div'),grid=document.querySelector('.seg-category-grid');
            const computed=e=>e?{display:getComputedStyle(e).display,position:getComputedStyle(e).position, width:e.getBoundingClientRect().width}:null;
            const css=[...document.styleSheets].map(s=>{let hasSegment=false,rules=0;try{rules=s.cssRules.length;hasSegment=[...s.cssRules].some(r=>r.cssText.includes('.seg-header-inner'));}catch{}return {url:s.href?new URL(s.href).pathname:null,rules,hasSegment};});
            return {header:computed(header),nav:computed(nav),grid:computed(grid),boundary:!!header?.closest('[data-layout-boundary="colecoes"]'),css};
          });
          assert.equal(row.layout.header?.display,'flex','CSS de cabeçalho segmentado não aplicado');
          assert.equal(row.layout.nav?.display,'flex','CSS de navegação segmentada não aplicado');
          assert.equal(row.layout.grid?.display,'grid','CSS de categorias segmentadas não aplicado');
        }
        assert.equal(errors.length,0,'runtime error');
        assert.equal(resources.length,0,'critical asset response error');
        row.ok=true;
      }catch(e){row.error=String(e.message).slice(0,800);}
      try{await page.screenshot({path:out+'/'+check.name+'-'+width+'.png',fullPage:false});}catch{}
      report.screens.push(row);console.log('SCREEN_SMOKE',JSON.stringify(row));await ctx.close();
    }
  }
}finally{
  if(browser)await browser.close();
  await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');
}
console.log('PRODUCTION_SMOKE',JSON.stringify({sha,health:report.health,screens:report.screens.map(x=>({name:x.name,width:x.width,ok:x.ok})),errors:report.screens.filter(x=>!x.ok).map(x=>({name:x.name,width:x.width,error:x.error}))}));
if(report.health.some(x=>!x.ok)||report.screens.some(x=>!x.ok)||report.screens.length!==12)process.exitCode=1;
