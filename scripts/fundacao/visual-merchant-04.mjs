import { chromium } from 'playwright';
import axe from 'axe-core';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const base='http://127.0.0.1:4197',out=process.env.EVA_VISUAL_DIR||'eva-visual';
await mkdir(out,{recursive:true});
const width=Number(process.env.EVA_VIEWPORTS);
assert.ok([390,768,1440,1920].includes(width));
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','dev','--host','127.0.0.1','--port','4197','--strictPort'],{env:{...process.env,VITE_SUPABASE_URL:'https://vitrina-test.supabase.co',VITE_SUPABASE_PUBLISHABLE_KEY:'test-key'},stdio:'ignore'});
let browser;const report=[];
try{
 for(let i=0;i<100;i++){if(await fetch(base).then(r=>r.ok,()=>false))break;if(i===99)throw Error('local server unavailable');await new Promise(r=>setTimeout(r,250))}
 browser=await chromium.launch();
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
 const user={id:'demo-user',aud:'authenticated',email:'demo@example.test',user_metadata:{full_name:'Lojista de teste'}};
 const store={id:'demo-shop',slug:'demo-shop',draft:{name:'Ateliê Exemplo',segment:'Moda e acessórios'},onboarding_step:7,suspended_at:null,sales_mode:'storefront'};
 const product={id:'demo-product',name:'Camiseta de teste',description:'Algodão',price_cents:5990,sale_price_cents:null,photos:['/store-demos/moda-4-1.webp'],visible:true,variants:[{id:'demo-variant',label:'M',stock:8,price_cents:5990,attributes:{}}]};
 const fixtures={user,stores:[store],subscriptions:[{store_id:store.id,status:'active',paid_until:'2099-01-01'}],products:[product],categories:[],orders:[],control_account_allowed:true,merchant_paid_access:true,merchant_plan_limits:{maxProducts:150,maxPhotos:5,productCount:1},commerce_connection_status:[{provider:'mercadopago',connected_at:'2026-12-01T12:00:00Z',expires_at:'2099-01-01T12:00:00Z'},{provider:'melhorenvio',connected_at:'2026-12-01T12:00:00Z',expires_at:'2099-01-01T12:00:00Z'}]};
 let checkFailure=false,delayCheck=false,checkRequests=0;
 await page.addInitScript(u=>localStorage.setItem('sb-vitrina-test-auth-token',JSON.stringify({access_token:'test-token',refresh_token:'test',token_type:'bearer',expires_at:Math.floor(Date.now()/1000)+3600,user:u})),user);
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.hostname==='vitrina-test.supabase.co'){
   const k=url.pathname.split('/').at(-1);
   return r.fulfill({json:fixtures[k]??[]});
  }
  if(url.origin!==base)return r.abort();
  if(url.pathname==='/api/integrations/start'){
   checkRequests++;
   return (async()=>{if(delayCheck)await new Promise(r=>setTimeout(r,500));return r.fulfill(checkFailure?{status:503,json:{message:'Indisponível no teste.'}}:{json:{connected:true,environment:'sandbox',checkedAt:'2026-12-04T12:00:00Z'}})})();
  }
  if(url.pathname==='/api/billing/account')return r.fulfill({json:{store:{id:store.id,slug:store.slug,mode:'storefront',onboardingStep:7},subscription:{status:'active',paidUntil:'2099-01-01',monthlyCents:2990,hasProvider:true},pendingCharge:null,charges:[],sandbox:true,plans:[{id:'storefront',title:'Loja Virtual',detail:'Checkout e entregas',monthlyCents:2990,available:true,features:[]}],personalized:{terms:{mode:'storefront',products:150,photos:5,monthlyCents:2990},scheduled:null,trial:null,trialAvailable:false,canSelect:false,usage:{products:1,photos:1}}}});
  if(url.pathname.startsWith('/api/'))return r.fulfill({status:503,json:{message:'Indisponível no cenário de teste.'}});
  return r.continue();
 });
 async function evidence(name){
   const r={name,width,errors:[]};report.push(r);
   await page.evaluate(()=>document.fonts.ready);
   await page.screenshot({path:out+'/'+name+'-'+width+'.png',fullPage:true,animations:'disabled'});
   if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))r.errors.push('horizontal-overflow');
   await page.addScriptTag({content:axe.source});
   r.axe=await page.evaluate(async()=>{const a=await window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return a.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))});
   if(r.axe.length)r.errors.push('axe');
   await page.keyboard.press('Tab');
   r.focusDetail=await page.evaluate(()=>{const e=document.activeElement;if(!e||e===document.body)return {visible:false,tag:e?.tagName??null};const s=getComputedStyle(e),b=e.getBoundingClientRect();return {visible:b.width>0&&b.height>0&&((s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>0)||s.boxShadow!=='none'),tag:e.tagName,role:e.getAttribute('role'),className:String(e.className).slice(0,160)}});
   r.focus=r.focusDetail.visible;
   if(!r.focus)r.errors.push('keyboard-focus');
 }
 for(const [name,path,heading] of [['dashboard','/painel','Visão geral'],['produtos','/painel?secao=produtos','Produtos'],['cadastro-produto','/painel?secao=produtos&novo=true','Novo produto'],['configuracao','/painel?secao=configuracao',null],['integracoes','/painel?secao=loja-integracoes','Integrações'],['frete','/painel?secao=loja-frete','Frete e retirada'],['meu-plano','/checkout','Meu plano']]){
   try{
    await page.goto(base+path);
    if(heading)await page.getByRole('heading',{name:heading,exact:true}).first().waitFor({timeout:12000});else await page.locator('.merchant-content-inner').waitFor();
    if(name==='integracoes')await page.getByRole('heading',{name:'Mercado Pago',exact:true}).waitFor();
    if(name==='produtos')await page.getByRole('rowheader',{name:product.name}).waitFor();
    if(name==='meu-plano')await page.getByText(/Ambiente de homologação/).waitFor();
    await evidence(name);
    if(name==='integracoes'){
      const checks=page.getByRole('button',{name:'Testar conexão'});
      delayCheck=true;await checks.first().click();
      await page.getByRole('button',{name:'Verificando…'}).waitFor();
      assert.ok(await page.getByRole('button',{name:'Verificando…'}).isDisabled());
      await evidence('integracoes-loading');
      await page.getByText(/acesso verificado sem gerar pagamentos ou fretes/).waitFor();
      await evidence('integracoes-success');
      checkFailure=true;await checks.last().click();
      await page.getByText(/Não foi possível confirmar a conexão/).waitFor();
      await evidence('integracoes-error');
      assert.equal(checkRequests,2);
    }
   }catch(e){report.push({name,width,errors:['journey failed'],detail:String(e.message).split('\n')[0]});await page.screenshot({path:out+'/'+name+'-'+width+'-failure.png',fullPage:true}).catch(()=>{});}
 }
 await page.close();
}finally{await browser?.close();server.kill();await writeFile(out+'/merchant-'+width+'.json',JSON.stringify(report,null,2));}
console.log(JSON.stringify(report));
assert.ok(report.every(x=>!x.errors.length),'merchant automated visual and journey gate failed; human review separate');
