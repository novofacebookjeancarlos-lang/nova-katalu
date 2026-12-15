const requestedWidths=process.env.EVA_VIEWPORTS?.split(',').map(Number)??[390,768,1440,1920];
if(!requestedWidths.length||requestedWidths.some(w=>![375,390,768,1280,1440,1920].includes(w)))throw Error('Invalid EVA_VIEWPORTS');
const { chromium } = require('playwright');
const axe = require('axe-core');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const fs=require('node:fs');const path=require('node:path');
const port=4216,origin=`http://127.0.0.1:${port}`;
const screenshots=process.env.MIGUEL_SCREENSHOTS||'artifacts/miguel/screenshots';
fs.mkdirSync(screenshots,{recursive:true});
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','dev','--host','127.0.0.1','--port',String(port),'--strictPort'],{
 env:{...process.env,VITE_SUPABASE_URL:'https://vitrina-test.supabase.co',VITE_SUPABASE_PUBLISHABLE_KEY:'test-key'},stdio:'ignore'
});
const offers=[
 {code:'plan.catalog.base',name:'Catálogo',kind:'base',mode:'catalog',products:100,photosPerProduct:5,service:null,dependencies:[],maxQuantity:1,offerId:'11111111-1111-4111-8111-111111111111',version:'1',monthlyUnitCents:1490,state:'available',private:false},
 {code:'plan.storefront.base',name:'Loja virtual',kind:'base',mode:'storefront',products:100,photosPerProduct:5,service:null,dependencies:[],maxQuantity:1,offerId:'22222222-2222-4222-8222-222222222222',version:'1',monthlyUnitCents:1990,state:'available',private:false},
 {code:'addon.google_shopping',name:'Google Shopping',kind:'addon',mode:'any',products:0,photosPerProduct:0,service:'google_shopping',dependencies:[],maxQuantity:1,offerId:null,version:null,monthlyUnitCents:null,state:'unpriced',private:false}
];
const state={allowed:false,panelAllowed:false,publicAllowed:false,reason:'not_contracted',source:'none',mode:null};
const user={id:'fixture-owner',email:'fixture@example.test',aud:'authenticated',email_confirmed_at:'2026-01-01T00:00:00Z'};
async function ready(){for(let i=0;i<100&&server.exitCode===null;i++){if(await fetch(origin).then(r=>r.ok,()=>false))return;await new Promise(r=>setTimeout(r,300))}throw Error('Vite não iniciou')}
async function navigate(page,url){
 for(let attempt=0;attempt<3;attempt++){
  try{return await page.goto(origin+url,{waitUntil:'domcontentloaded'});}
  catch(error){
   if(!(/interrupted by another navigation|net::ERR_ABORTED/.test(String(error)))||attempt===2)throw error;
   await page.waitForLoadState('domcontentloaded').catch(()=>{});
  }
 }
}
// All independent cases run; the final assertion is mandatory, including every failure.
const failures=[];
function recordFailure(width,stage,detail){
 const failure={width,stage,...detail};failures.push(failure);
 console.error("VISUAL_FAILURE",JSON.stringify(failure));
}
function recordViolations(width,stage,violations){
 console.log("VISUAL_AXE",JSON.stringify({width,stage,violations}));
 if(violations.length)recordFailure(width,stage,{violations});
}
async function collectCase(width,stage,run){
 try{await run();}catch(error){recordFailure(width,stage,{error:String(error.stack||error)});}
}
async function capture(page,file,axeScope='body'){
 await page.evaluate(()=>document.fonts.ready);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),page.viewportSize().width,'Overflow em '+file);
 await page.addScriptTag({content:axe.source});
 const errors=await page.evaluate(async scope=>(await axe.run(scope,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})),axeScope);
 recordViolations(page.viewportSize().width,file,errors);
 await page.screenshot({path:path.join(screenshots,file),animations:"disabled",timeout:20000});
}
async function fixture(page,identified=false){
 let rejectQuote=true;
 await page.route('https://vitrina-test.supabase.co/**',route=>{
  const end=new URL(route.request().url()).pathname.split('/').at(-1);
  const mocks={control_account_allowed:true,merchant_paid_access:false,stores:identified?[{id:'fixture-store',slug:'fixture-loja',draft:{name:'Loja de teste'},published:null,sales_mode:'catalog',onboarding_step:1}]:[],subscriptions:[],products:[],orders:[],categories:[]};
  return route.fulfill({json:end==='stores'&&identified&&route.request().headers()['accept']?.includes('object')?mocks.stores[0]:mocks[end]??[]});
 });
 await page.route('**/api/commercial**',route=>{
  const request=route.request();const url=new URL(request.url());
  if(request.method()==='GET')return route.fulfill({json:url.searchParams.get('view')==='lifetimeStatus'?{selection:{required:true,mode:null,status:'none'}}:url.searchParams.get('view')==='state'?{state}:{offers}});
  const body=request.postDataJSON();
  if(body.action==='quote'&&rejectQuote){rejectQuote=false;return route.fulfill({status:503,json:{message:'Novas contratações indisponíveis.'}});}
  if(body.action==='quote')return route.fulfill({json:{quote:{quoteId:'33333333-3333-4333-8333-333333333333',quoteHash:'a'.repeat(64),monthlyTotalCents:1490,currency:'BRL',mode:'catalog',expiresOn:'2099-01-01',items:[{offerId:offers[0].offerId,code:offers[0].code,version:'1',quantity:1,unitCents:1490,lineCents:1490,kind:'base'}]},terms:{quoteId:'33333333-3333-4333-8333-333333333333',operationKind:'initial',chargeCents:1490}}});
  if(body.action==='accept')return route.fulfill({status:202,json:{finance:'awaiting_verified_provider_observation',accepted:{operationId:body.operationId,state:'pending'}}});
  return route.fulfill({status:410,json:{message:'Indisponível'}});
 });
 await page.route('**/api/**',route=>route.request().url().includes('/api/commercial')?route.fallback():route.fulfill({status:503,json:{message:'Serviço não disponível no teste'}}));
}
(async()=>{await ready();const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
 try{for(const width of requestedWidths){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});await fixture(page);
  for(const [url,name,heading] of [['/','entrada','Ofereça catálogos e lojas virtuais aos seus clientes.'],['/acesso?modo=entrar','login','Acesse seu painel'],['/acesso?modo=cadastro','cadastro-restrito','Acesse seu painel'],['/acesso?modo=recuperar','recuperar','Recupere sua senha']]){
   await collectCase(width,name,async()=>{await navigate(page,url);await page.getByRole('heading',{name:heading,exact:true}).waitFor();await capture(page,`${name}-${width}.png`);});
  }
  for(const id of ['colecoes','classico','vitrine2']){
   await collectCase(width,'vitrine-'+id,async()=>{
   await navigate(page,'/loja/~'+id);
   await page.locator('[data-storefront="'+id+'"]').waitFor();
   assert.equal(await page.locator('[data-storefront]').count(),1);
   await capture(page,'vitrine-'+id+'-'+width+'.png');
   });
  }
  for(const id of ['geral','fitness','sneakers','rituais']){
   await collectCase(width,'demo-retirada-'+id,async()=>{await navigate(page,'/loja/~'+id);
   assert.equal(await page.locator('[data-storefront]').count(),0);});
  }
  await page.close();
  await collectCase(width,'identidade',async()=>{
  const signed=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
  await signed.addInitScript(u=>localStorage.setItem('sb-vitrina-test-auth-token',JSON.stringify({access_token:'test-token',token_type:'bearer',refresh_token:'test',expires_at:Math.floor(Date.now()/1000)+3600,user:u})),user);
  await fixture(signed);
  await navigate(signed,'/checkout');
  await signed.getByRole('heading',{name:'Qual é o nome da sua loja?'}).waitFor({timeout:12000});
  assert.doesNotMatch(await signed.locator('body').innerText(),/Mensalidade|Contratar|R\$/);
  await capture(signed,'identidade-'+width+'.png');
  await signed.close();
  });
  await collectCase(width,'plano-vitalicio',async()=>{
  const chooser=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
  await chooser.addInitScript(u=>localStorage.setItem('sb-vitrina-test-auth-token',JSON.stringify({access_token:'test-token',token_type:'bearer',refresh_token:'test',expires_at:Math.floor(Date.now()/1000)+3600,user:u})),user);
  await fixture(chooser,true);
  await navigate(chooser,'/onboarding');
  await chooser.getByRole('heading',{name:'Escolha seu plano vitalício'}).waitFor({timeout:12000});
  await chooser.getByRole('radio',{name:/Loja virtual vitalícia/}).check();
  await capture(chooser,'plano-vitalicio-'+width+'.png');
  await chooser.close();
  });
  for(const context of browser.contexts())await context.close();
  console.log(width,'login, vitrine, identidade e redirecionamento sem venda OK');
 }assert.deepEqual(failures,[],"Todas as verificações públicas e de acesso são obrigatórias");}finally{await browser.close()}}
)().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.kill());
