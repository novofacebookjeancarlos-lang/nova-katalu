// F03: real editor + real canonical PG17 save/publish/public read, synthetic media only.
import assert from "node:assert/strict";
import {execFileSync,spawn} from "node:child_process";
import {randomUUID} from "node:crypto";
import {createServer} from "node:http";
import fs from "node:fs";
import path from "node:path";
import {chromium} from "playwright";
import {literal as q} from "./roberto-http-fixture.mjs";
const name=process.argv[2],database="f03_editor",origin="http://127.0.0.1:4300",api="http://127.0.0.1:4301";
const out=process.env.F03_OUTPUT??"artifacts/f03-editor";
assert.equal(process.env.GITHUB_ACTIONS,"true");
assert.match(name,/^eva-reconstruction-pg-\d+-\d+$/);
for(const k of ["DATABASE_URL","PGHOST","PGSERVICE","PGPASSWORD","SUPABASE_DB_URL"])assert(!process.env[k]);
const docker=(args,input)=>execFileSync("docker",args,{input,encoding:"utf8",stdio:["pipe","pipe","pipe"],maxBuffer:16*1024*1024}).trim();
const query=(db,s)=>docker(["exec","-i",name,"psql","-XqAt","-v","ON_ERROR_STOP=1","-U","postgres","-d",db],s);
assert.equal(docker(["inspect","-f","{{.HostConfig.NetworkMode}}",name]),"none");
assert.equal(query("eva_fixture","select id from eva_isolated.marker"),"synthetic-only");
assert.equal(query("eva_fixture","select current_setting('server_version_num')::int between 170000 and 179999"),"t");
docker(["exec",name,"createdb","-U","postgres","-T","eva_fixture",database]);
const sql=s=>query(database,s),json=s=>JSON.parse(sql(s));
const actor=randomUUID(),session=randomUUID(),slug="atleta-f03-homologacao",token="fixture-f03-"+randomUUID();
const auth="set role authenticated;set request.jwt.claim.sub="+q(actor)+";set request.jwt.claim.session_id="+q(session)+";set request.jwt.claim.aal='aal1';set request.jwt.claim.role='authenticated';";
const anon="set role anon;set request.jwt.claim.role='anon';";
const widths=[375,390,768,1280,1440,1920],records=[],rpcLog=[],assets=new Map();
const save=()=>fs.writeFileSync(path.join(out,"editor-published-evidence.json"),JSON.stringify({scope:"isolated PostgreSQL 17, real RPCs; synthetic image transport only",records,rpcLog},null,2));
fs.mkdirSync(out,{recursive:true});
const oldTheme={layoutId:"classico",name:"Loja antes da edição",font:"moderno",accent:"#18304a",settings:{purchaseMode:"bag",showPrice:true,showSearch:true,showCategories:true,showPromotion:true,installments:3,pixPercent:5,footer:{payments:["pix","visa"],pickup:true,delivery:true,returns:"Consulte nossa política de trocas."}}};
sql("update public.platform_billing_environment set environment='sandbox' where singleton;update public.personalized_trial_campaign set enabled=true where singleton=true;"+
 "insert into billing_private.accounts(environment,account_id,wallet_id) values('sandbox','91000000-0000-4000-8000-000000000081','91000000-0000-4000-8000-000000000082') on conflict do nothing;"+
 "insert into auth.users(id,email,email_confirmed_at) values("+q(actor)+","+q(slug+"@example.invalid")+",now());"+
 "insert into auth.sessions(id,user_id) values("+q(session)+","+q(actor)+");");
const account=sql("select account_id::text from billing_private.accounts where environment='sandbox'");
const offer=sql("select current_offer_id from commercial_private.offer_availability where service_code='plan.catalog.base'");
const shop=sql("select public.commercial_ensure_minimal_store("+q(actor)+","+q(slug)+")");
const quote=json("select public.commercial_quote_bundle("+q(shop)+","+q(actor)+",'sandbox',"+q(account)+","+q([{offerId:offer,quantity:1}])+");");
const op=randomUUID();
sql("select public.commercial_accept_bundle("+q(shop)+","+q(actor)+",'sandbox',"+q(account)+","+q(quote.quoteId)+","+q(op)+","+q(quote.quoteHash)+");");
sql("select public.commercial_start_trial("+q(shop)+","+q(actor)+","+q(op)+",true);");
sql("update public.stores set draft="+q(oldTheme)+",published="+q(oldTheme)+",onboarding_step=7 where id="+q(shop)+";");
const cats=["Caminhada","Casual","Corrida","Performance","Treino","Urban"];
const imageGroups=[3,1,2,2,3,4];
for(let i=0;i<cats.length;i++){
 const cid=randomUUID();
 sql("insert into public.categories(id,store_id,name,photo) values("+[q(cid),q(shop),q(cats[i]),q(origin+"/store-demos/esporte-"+imageGroups[i]+"-1.webp")].join(",")+");");
 for(let j=1;j<=4;j++){
  const pid=randomUUID(),label="Tênis "+cats[i]+" "+["Core","Motion","Pulse","Street"][j-1],price=23990+1000*i+2000*j;
  const photos=[1,2,3].map(n=>origin+"/store-demos/esporte-"+imageGroups[i]+"-"+(((j+n-2)%5)+1)+".webp");
  sql("set request.jwt.claim.sub="+q(actor)+";set request.jwt.claim.role='authenticated';"+
   "insert into public.products(id,store_id,category_id,name,description,price_cents,sale_price_cents,photos,visible) values("+[q(pid),q(shop),q(cid),q(label),q("Seleção demonstrativa "+cats[i]+". Consulte as opções e a numeração disponível."),price,price-3000,"ARRAY["+photos.map(q).join(",")+"]::text[]",true].join(",")+");"+
   [37,38,39,40].map(n=>"insert into public.variants(id,store_id,product_id,label,stock) values("+[q(randomUUID()),q(shop),q(pid),q(String(n)),5].join(",")+");").join(""));
 }
}
const windowRead=(args={shop_slug:slug})=>json(anon+"select coalesce(public.public_catalog_window("+Object.entries(args).map(([k,v])=>k+"=>"+(Array.isArray(v)?"ARRAY["+v.map(q).join(",")+"]::uuid[]":q(v))).join(",")+")::text,'null');");
assert.equal(windowRead()?.theme.name,oldTheme.name,"fixture public rights must be real");

 // Explicit privileged-boundary checks in the disposable database; no fixture permissions added.
const catId=sql("select id from public.categories where store_id="+q(shop)+" order by name limit 1");
const key="vitrina-media/"+shop+"/product/"+randomUUID()+".webp", imageUrl="https://img.kataluu.com.br/"+key;
const mediaCheck=(mutation,expected)=>{
 const check="select public.public_media_reference_allowed("+q(shop)+","+q(key)+"),public.public_media_reference_allowed_indexed("+q(shop)+","+q(key)+");";
 assert.equal(sql("begin;"+mutation+";set local role service_role;"+check+"rollback;"),expected);
};
const mobileTheme={...oldTheme,settingsByLayout:{classico:{mobileBanners:[imageUrl]}}};
const setTheme=(field,theme)=>"update public.stores set "+field+"="+q(theme)+"::jsonb where id="+q(shop);
mediaCheck("select 1 where false","f|f");
mediaCheck(setTheme("draft",mobileTheme),"f|f");
mediaCheck(setTheme("published",mobileTheme),"t|t");
mediaCheck(setTheme("published",{...mobileTheme,layoutId:"colecoes"}),"f|f");
mediaCheck(setTheme("published",{...mobileTheme,layoutId:"vitrine2"}),"f|f");
const callCover=(store,category,photo)=>"select public.commercial_category_cover_mutation("+[q(store),q(category),q(photo)].join(",")+");";
assert.equal(sql("begin;"+auth+callCover(shop,catId,imageUrl)+"rollback;"),catId);
assert.throws(()=>sql(anon+callCover(shop,catId,imageUrl)),/permission denied/);
assert.throws(()=>sql(auth+callCover(randomUUID(),catId,imageUrl)),/COMMERCIAL_CATEGORY_SCOPE_DENIED/);
assert.throws(()=>sql(auth+callCover(shop,randomUUID(),imageUrl)),/COMMERCIAL_CATEGORY_NOT_FOUND/);
assert.throws(()=>sql(auth+callCover(shop,catId,"javascript:invalid")),/COMMERCIAL_CATEGORY_INPUT_INVALID/);
assert.throws(()=>sql(auth+"update public.categories set photo="+q(imageUrl)+" where id="+q(catId)),/permission denied/);
records.push({stage:"privileged-boundaries",checks:11,media:"draft/active/inactive + legacy/indexed parity",category:"owner/anon/foreign tenant/invalid id/invalid URL/direct write"});
save();
const ownerRow=()=>json(auth+"select row_to_json(s) from (select id,slug,draft,onboarding_step,suspended_at,sales_mode,published from public.stores where id="+q(shop)+") s;");
const headers={"access-control-allow-origin":origin,"access-control-allow-headers":"authorization,apikey,content-type,x-client-info,prefer,accept-profile,content-profile,range,x-shop,x-media-area","access-control-allow-methods":"GET,POST,PATCH,OPTIONS","access-control-expose-headers":"content-range","cache-control":"no-store"};
const body=async req=>{const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;assert(size<6*1024*1024);chunks.push(chunk)}return Buffer.concat(chunks)};
const send=(res,status,data,type="application/json")=>{res.writeHead(status,{...headers,"content-type":type});res.end(type==="application/json"?JSON.stringify(data):data)};
const http=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,api),owner=req.headers.authorization==="Bearer "+token;
  if(req.method==="OPTIONS"){res.writeHead(204,{...headers,"access-control-allow-headers":req.headers["access-control-request-headers"]??headers["access-control-allow-headers"]});return res.end()}
  if(url.pathname==="/fixture-upload"){
   assert(owner&&req.method==="POST"&&req.headers["x-shop"]===shop);const bytes=await body(req),type=req.headers["content-type"];
   assert(/^image\/(png|jpeg|webp|avif)$/.test(type)&&bytes.length>0);
   const key="/fixture-assets/"+randomUUID();assets.set(key,{bytes,type});rpcLog.push({method:"synthetic-upload",size:bytes.length,key});
   return send(res,200,{url:api+key});
  }
  if(url.pathname.startsWith("/fixture-assets/")){
   const item=assets.get(url.pathname);assert(item&&req.method==="GET");return send(res,200,item.bytes,item.type);
  }
  const rpc=url.pathname.match(/^\/rest\/v1\/rpc\/(save_store_theme_patch|publish_store_if_revision|public_catalog_window|commercial_category_cover_mutation)$/);
  if(rpc){
   const args=JSON.parse((await body(req)).toString());const fn=rpc[1];
   if(fn==="public_catalog_window"){
    assert.equal(args.shop_slug,slug);rpcLog.push({fn,role:"anon",product:args.product_ref??null});return send(res,200,windowRead(args));
   }
   assert(owner&&(args.p_store??args.shop)===shop);
   if(fn==="commercial_category_cover_mutation"){
    const result=json(auth+"select to_json(public.commercial_category_cover_mutation("+[q(shop),q(args.category_id),q(args.photo_url)].join(",")+"));");
    rpcLog.push({fn:"category-photo-update",role:"authenticated",id:result});return send(res,200,result);
   }
   let result;
   if(fn==="save_store_theme_patch"){
    result=json(auth+"select public.save_store_theme_patch("+[q(shop),q(args.p_expected)+"::jsonb",q(args.p_patch)+"::jsonb",q(args.p_onboarding)].join(",")+");");
   }else result=json(auth+"select to_json(public.publish_store_if_revision("+q(shop)+","+q(args.p_expected_revision)+"));");
   rpcLog.push({fn,role:"authenticated",revision:args.p_expected_revision??result?.revision??null});return send(res,200,result);
  }
  assert(owner,"owner table read requires synthetic authenticated session");
  const params=url.searchParams;
  const rowFilter=params.get("store_id")??params.get("id");
  assert(rowFilter==="eq."+shop,"unexpected owner store filter");
  if(url.pathname==="/rest/v1/stores"){
   const row=ownerRow();const select=params.get("select").split(",");
   return send(res,200,Object.fromEntries(select.map(k=>[k,row[k]])));
  }
  if(url.pathname==="/rest/v1/categories"){
   return send(res,200,json(auth+"select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'photo',photo) order by name),'[]') from public.categories where store_id="+q(shop)+";"));
  }
  assert.equal(url.pathname,"/rest/v1/products");
  return send(res,200,json(auth+"select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object('variants',(select coalesce(jsonb_agg(to_jsonb(v) order by label),'[]') from public.variants v where v.product_id=p.id and v.store_id=p.store_id)) order by p.id),'[]') from public.products p where p.store_id="+q(shop)+";"));
 }catch(e){console.error("F03 loopback",req.url,String(e.stderr??e.message));send(res,400,{code:"FIXTURE_SQL",message:String(e.stderr??e.message).slice(0,600)})}
});
await new Promise(resolve=>http.listen(4301,"127.0.0.1",resolve));
const vite=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4300","--strictPort"],{env:{...process.env,VITE_SUPABASE_URL:api,VITE_SUPABASE_PUBLISHABLE_KEY:"fixture-anon"},stdio:"inherit"});
let browser;
const html='<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div><script type="module">import RefreshRuntime from "/@react-refresh";RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;await import("/tests/fixtures/f03-editor-harness.tsx");</script></body></html>';
const editorUrl=origin+"/__f03_editor?shop="+shop+"&token="+token;
const store=p=>p.locator('[data-storefront="classico"]');
async function prepare(width,height=900){
 const p=await browser.newPage({viewport:{width,height},reducedMotion:"reduce"});
 p.on("pageerror",e=>console.error("F03 browser error:",e.message));
 p.on("console",m=>{if(m.type()==="error")console.error("F03 browser console:",m.text())});
 p.on("requestfailed",req=>{if(req.url().startsWith(origin)||req.url().startsWith(api))console.error("F03 request failed:",new URL(req.url()).pathname,req.failure())});
 p.on("response",res=>{if(res.status()>=400&&(res.url().startsWith(origin)||res.url().startsWith(api)))console.error("F03 HTTP",res.status(),new URL(res.url()).pathname)});
 await p.route("**/*",async route=>{
  const u=new URL(route.request().url());
  if(u.origin===origin&&u.pathname==="/__f03_editor")return route.fulfill({contentType:"text/html",body:html});
  if(u.origin===origin&&u.pathname==="/api/media"&&route.request().method()==="POST")return route.fulfill({response:await route.fetch({url:api+"/fixture-upload"})});
  if(u.origin===api)return route.fulfill({response:await route.fetch()});
  if(u.origin===origin)return route.continue();
  return route.abort();
 });
 return p;
}
async function goto(p,url){for(let i=0;i<3;i++){try{await p.goto(url,{waitUntil:"domcontentloaded"});return}catch(e){if(i===2||!String(e).match(/interrupted by another navigation|net::ERR_ABORTED/))throw e}}}
async function ready(p){await store(p).locator(".virtual-product-name").first().waitFor({timeout:30000});await store(p).getByRole("button",{name:/Abrir carrinho,/}).waitFor()}
async function loadMedia(p){await p.evaluate(()=>{document.querySelectorAll("img").forEach(img=>img.loading="eager")});await p.waitForFunction(()=>document.fonts.status==="loaded"&&[...document.images].every(img=>img.complete),null,{timeout:20000})}
async function signature(p){
 return store(p).evaluate(el=>{
  const c=getComputedStyle(el),select=s=>[...el.querySelectorAll(s)].map(x=>x.textContent.trim());
  const banner=el.querySelector('[data-banner-part="stage"] img'),r=banner?.getBoundingClientRect(),stage=banner?.closest('[data-banner-part="stage"]')?.getBoundingClientRect();
  return {name:el.querySelector(".virtual-brand span")?.textContent,logo:el.querySelector(".virtual-brand img")?.getAttribute("src"),announcement:el.querySelector(".virtual-notice")?.textContent,
   palette:["background","surface","text","primary","promotion"].map(k=>c.getPropertyValue("--shop-"+k).trim()),font:c.fontFamily,department:el.querySelector(".virtual-departments h2")?.textContent,productsTitle:el.querySelector(".virtual-product-heading")?.textContent,
   departments:select(".virtual-department-name"),covers:[...el.querySelectorAll(".virtual-department-cover img")].map(x=>x.getAttribute("src")),products:select(".virtual-product-name"),prices:select(".virtual-pricing strong"),banners:[...el.querySelectorAll(".virtual-hero img,.classic-section-banner img")].map(x=>x.getAttribute("src")),columns:getComputedStyle(el.querySelector(".catalog-product-grid")).gridTemplateColumns.split(" ").length,
   width:el.clientWidth,scrollWidth:el.scrollWidth,ratio:r&&stage&&banner.naturalWidth?Math.abs(r.width/r.height-banner.naturalWidth/banner.naturalHeight):null,
   stageGap:r&&stage?Math.abs(stage.height-r.height):null};
 });
}
async function capture(p,file){await loadMedia(p);await p.screenshot({path:path.join(out,file+".png"),fullPage:true,animations:"disabled"})}
async function artwork(){
 const p=await browser.newPage({viewport:{width:1400,height:420},deviceScaleFactor:1});
 const src=fs.readFileSync("public/store-demos/esporte-retail-banner.svg","utf8").match(/href="(data:image\/[^"]+)"/)[1];
 const make=async(title,accent,filename,portrait=false)=>{
  const w=portrait?420:1400,h=420;
  await p.setViewportSize({width:w,height:h});
  await p.setContent('<html><body style="margin:0;background:#141c29"><svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'"><defs><linearGradient id="shade"><stop stop-color="#101927"/><stop offset="1" stop-color="#101927" stop-opacity="0"/></linearGradient></defs><rect width="100%" height="100%" fill="#141c29"/><image href="'+src+'" x="'+(portrait?0:590)+'" y="0" width="'+(portrait?420:810)+'" height="420" preserveAspectRatio="xMidYMid slice"/><rect width="'+(portrait?420:880)+'" height="420" fill="url(#shade)"/><rect x="56" y="48" width="190" height="34" fill="'+accent+'"/><text x="70" y="72" fill="white" font-family="Arial" font-size="16" font-weight="bold">SELEÇÃO ATLETA</text><text x="56" y="158" fill="white" font-family="Arial" font-size="62" font-weight="900" font-style="italic">SUPERE</text><text x="56" y="224" fill="'+accent+'" font-family="Arial" font-size="62" font-weight="900" font-style="italic">'+title+'</text><text x="56" y="280" fill="white" font-family="Arial" font-size="22">Conheça nossa seleção esportiva.</text><rect x="56" y="320" width="210" height="54" fill="white"/><text x="78" y="355" font-family="Arial" fill="#141c29" font-size="20" font-weight="bold">Ver produtos →</text></svg></body></html>');
  const file=path.join(out,filename+".png");await p.screenshot({path:file});return file;
 };
 const banner=await make("SEU RITMO.","#f05a2a","arte-campanha");
 const second=await make("SEUS LIMITES.","#f05a2a","arte-secundaria");
 await p.setViewportSize({width:800,height:800});
 await p.setContent(`<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="#141c29"/><stop offset="1" stop-color="#141c29" stop-opacity="0"/></linearGradient></defs><rect width="800" height="800" fill="#141c29"/><image href="${src}" x="0" y="300" width="800" height="500" preserveAspectRatio="xMidYMid slice"/><rect width="800" height="440" fill="url(#s)"/><rect x="56" y="52" width="232" height="42" fill="#e13c13"/><text x="74" y="80" fill="white" font-size="21" font-weight="bold" font-family="Arial">SELEÇÃO ATLETA</text><text x="56" y="178" fill="white" font-size="82" font-family="Arial" font-style="italic" font-weight="900">SUPERE</text><text x="56" y="265" fill="#ff7144" font-size="82" font-family="Arial" font-style="italic" font-weight="900">SEU RITMO.</text><text x="56" y="320" fill="white" font-size="28" font-family="Arial">Conheça nossa seleção esportiva.</text><rect x="56" y="672" width="240" height="64" fill="white"/><text x="78" y="714" fill="#141c29" font-size="25" font-weight="bold" font-family="Arial">Ver produtos →</text></svg></body>`);
 const mobile=path.join(out,"arte-campanha-mobile.png");await p.screenshot({path:mobile});
 await p.setViewportSize({width:150,height:150});await p.setContent('<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="150" height="150"><rect width="150" height="150" fill="#e13c13"/><path d="M32 118L77 32h28l-45 86zm51 0 29-56 14 56z" fill="white"/></svg>');const logo=path.join(out,"arte-logo.png");await p.screenshot({path:logo});
 await p.close();return {banner,second,logo,mobile};
}
async function upload(p,selector,file){
 const before=rpcLog.filter(x=>x.method==="synthetic-upload").length;
 await p.locator(selector).setInputFiles(file);
 await p.waitForFunction(()=>[...document.querySelectorAll(".media-upload[aria-busy=true]")].length===0,null,{timeout:15000});
 assert.equal(rpcLog.filter(x=>x.method==="synthetic-upload").length,before+1);
}
try{
 for(let i=0;i<160;i++){if(await fetch(origin).then(r=>r.ok,()=>false))break;if(i===159)throw Error("Vite unavailable");await new Promise(r=>setTimeout(r,250))}
 browser=await chromium.launch();
 const art=await artwork(),editor=await prepare(1440,1000);
 await goto(editor,editorUrl);try{await ready(editor)}catch(e){console.error("F03 editor mount:",await editor.locator("body").innerText().catch(()=>"(unavailable)"));await editor.screenshot({path:path.join(out,"editor-mount-failure.png"),fullPage:true}).catch(()=>{});throw e}
 assert.equal((await signature(editor)).name,oldTheme.name);
 await editor.locator("#edit-data").getByLabel("Nome",{exact:true}).fill("ATLETA");
 await editor.getByLabel("Barra de aviso (opcional)").fill("Sua próxima conquista começa aqui. Conheça nossa seleção.");
 await editor.locator('input[name="storefront-font"][value="minimal"]').check();
 for(const [label,value] of [["Fundo","#ffffff"],["Cards e campos","#ffffff"],["Texto","#141c29"],["Principal","#d93d13"],["Promoções","#c5300b"]])await editor.getByRole("textbox",{name:"Código HEX de "+label,exact:true}).fill(value);
 await editor.getByLabel("Contorno dos cards").selectOption("sm");
 await editor.getByLabel("Estilo do botão").selectOption("outline");
 await editor.getByRole("radio",{name:"5 colunas",exact:true}).check();
 await editor.getByLabel("Título dos departamentos").fill("Compre por departamento");
 await editor.getByLabel("Título dos produtos").fill("Destaques da semana");
 const logoInput='#edit-brand [data-area="logo"] input[type=file]';
 await upload(editor,logoInput,art.logo);
 await upload(editor,'#edit-brand [data-area="banner"] input[type=file]',art.banner);
 await upload(editor,'#edit-brand [data-area="banner"] input[type=file]',art.second);
 await upload(editor,'[data-classic-mobile-banner] input[type=file]',art.mobile);
 await upload(editor,'#edit-classic-sections .classic-inline-banner:has(>strong:text-is("Banner entre coleções")) input[type=file]',art.second);
 // The selector above is intentionally specific to the first inline banner.
 // Use a real distinct second slot and one category cover.
 await upload(editor,'#edit-classic-sections .classic-inline-banner:has(>strong:text-is("Banner final")) input[type=file]',art.banner);
 await upload(editor,'#edit-classic-sections .classic-category-cover-row:first-child input[type=file]',path.resolve("public/store-demos/esporte-3-1.webp"));
 await editor.waitForFunction(()=>document.querySelectorAll(".classic-section-banner img").length===2);await editor.waitForFunction(()=>!document.querySelector(".classic-category-cover-row[aria-busy=true]"));
 const before=ownerRow();assert.equal(before.published.name,oldTheme.name);assert.equal(windowRead().theme.name,oldTheme.name);
 await editor.locator(".appearance-heading").getByRole("button",{name:"Publicar alterações",exact:true}).click();
 await editor.locator("#f03-save-status").getByText("Vitrine publicada e confirmada.",{exact:true}).waitFor({timeout:30000});
 const after=ownerRow();assert.equal(after.draft.name,"ATLETA");assert.deepEqual(after.draft,after.published);
 assert.equal(after.published.font,"minimal");assert.equal(after.published.palette.primary,"#d93d13");
 assert.equal(after.published.settingsByLayout.classico.columns,5);assert.equal(after.published.settingsByLayout.classico.productsTitle,"Destaques da semana");
 assert.equal(after.published.banners.length,2);assert(after.published.logo.startsWith(api+"/fixture-assets/"));
 assert.equal(after.published.settingsByLayout.classico.mobileBanners.length,1);
 assert(after.published.settingsByLayout.classico.middleBanner);assert(after.published.settingsByLayout.classico.bottomBanner);
 assert.equal(windowRead().theme.name,"ATLETA");assert.deepEqual(windowRead().theme,after.published);
 records.push({stage:"real-editor-save-publish",draft:after.draft,published:after.published,publicTheme:windowRead().theme,categoryPhotos:windowRead().categoryPhotos});save();
 await goto(editor,editorUrl);await ready(editor);
 assert.equal(await editor.locator("#edit-data").getByLabel("Nome",{exact:true}).inputValue(),"ATLETA");
 assert.equal(await editor.getByLabel("Título dos produtos").inputValue(),"Destaques da semana");
 const previews={};
 for(const [device,width] of [["Celular",390],["Desktop",1280]]){
  await editor.locator(".appearance-devices").getByRole("button",{name:device,exact:true}).click();
  await editor.waitForFunction(w=>document.querySelector('[data-storefront="classico"]')?.clientWidth===w,width);
  await loadMedia(editor);previews[width]=await signature(editor);
  await capture(editor,"editor-real-"+width);
 }
 const publicUrl=origin+"/loja/"+slug;
 for(const width of widths){
  const p=await prepare(width);
  try{
   await goto(p,publicUrl);await ready(p);await loadMedia(p);
   const actual=await signature(p);assert.equal(actual.width,width);assert.equal(actual.scrollWidth,width);assert(actual.stageGap<1&&actual.ratio<.02,"banner must not letterbox or distort");
   assert.equal(actual.banners[0],width<=600?after.published.settingsByLayout.classico.mobileBanners[0]:after.published.banners[0]);
   if(previews[width]){
    const a={...actual},b={...previews[width]};for(const key of ["width","scrollWidth","stageGap","ratio"]){delete a[key];delete b[key]}
    assert.deepEqual(a,b,"editor/public visual content and computed identity mismatch at "+width);
   }
   records.push({stage:"published-home",width,...actual});save();await capture(p,"public-home-"+width);
   await store(p).locator(".virtual-product-photo").first().click();await store(p).locator("[data-store-detail]").waitFor();
   await p.evaluate(()=>scrollTo(0,0));assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
   await capture(p,"public-product-"+width);
   await store(p).locator(".classic-detail-buy").click();await p.locator('dialog[open] .vs-bag-items li').first().waitFor();
   const box=await p.locator("dialog[open]").boundingBox();assert(box&&box.x>=-1&&box.x+box.width<=width+1);
   await capture(p,"public-cart-"+width);records.push({stage:"published-pdp-cart",width});save();
  }finally{await p.close()}
 }
 await editor.close();
 assert(rpcLog.some(x=>x.fn==="save_store_theme_patch"&&x.role==="authenticated"));
 assert(rpcLog.some(x=>x.fn==="publish_store_if_revision"&&x.role==="authenticated"));
 assert(rpcLog.some(x=>x.fn==="category-photo-update"));
 assert(rpcLog.some(x=>x.fn==="public_catalog_window"&&x.role==="anon"&&x.product));
 assert.equal(records.filter(x=>x.stage==="published-home").length,6);
 console.log("F03_EDITOR_PG17_PASS: persisted draft/publish, real public route, 390/1280 parity and 18 complete public captures");
}finally{save();await browser?.close();vite.kill();http.close();}