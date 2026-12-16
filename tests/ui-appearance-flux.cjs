const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const {createServer}=require("node:http");
const fs=require("node:fs/promises");
const path=require("node:path");
const axe=require("axe-core");
const out="artifacts/appearance-flux",base="http://127.0.0.1:4293";
const owner={id:"00000000-0000-4000-8000-000000000001",aud:"authenticated",email:"appearance-fixture@example.test",email_confirmed_at:"2026-12-01T10:00:00Z"};
const storeId="00000000-0000-4000-8000-000000000002",categoryId="00000000-0000-4000-8000-000000000003";
const initial={name:"Loja de teste",layoutId:"classico",settings:{showPrice:true},settingsByLayout:{}};
const products=Array.from({length:4},(_,i)=>({id:"00000000-0000-4000-8000-"+String(100+i).padStart(12,"0"),name:"Produto de teste "+(i+1),description:"Produto do ambiente isolado",category:"Casa",category_id:categoryId,photos:["/brand/katalu-horizontal.webp"],price_cents:5000+i*1000,visible:true,stock:10,variants:[]}));
let categoryPhoto=null,store,failSave=false,failUpload=false,uploadUrl="",revision=0,calls=[],server,browser;
const mock=createServer(async(req,res)=>{
 res.setHeader("Access-Control-Allow-Origin","*");res.setHeader("Access-Control-Allow-Methods","GET, POST, PATCH, OPTIONS");res.setHeader("Access-Control-Allow-Headers",req.headers["access-control-request-headers"]||"*");res.setHeader("Content-Type","application/json");res.setHeader("Access-Control-Expose-Headers","content-range");
 if(req.method==="OPTIONS"){res.end();return;}
 const chunks=[];for await(const chunk of req)chunks.push(chunk);let body={};try{body=JSON.parse(Buffer.concat(chunks).toString()||"{}");}catch{}
 const url=new URL(req.url,"http://localhost"),key=url.pathname.split("/").at(-1);let data;
 if(key==="save_store_theme_patch"){calls.push({key,body});if(failSave){res.statusCode=400;res.end(JSON.stringify({message:"STORE_CONCURRENT_EDIT",code:"P0001"}));return;}const patch=body.p_patch??body.patch??body.p_theme_patch??{};store.draft={...store.draft,...patch,settings:{...store.draft.settings,...patch.settings}};revision++;data={draft:store.draft,revision};}
 else if(key==="publish_store_if_revision"){calls.push({key,body});if(body.p_expected_revision!==revision){res.statusCode=400;res.end(JSON.stringify({message:"STORE_CONCURRENT_EDIT",code:"P0001"}));return;}store.published=structuredClone(store.draft);data=true;}
 else if(key==="categories"&&req.method==="PATCH"){assert.equal(url.searchParams.get("id"),"eq."+categoryId);assert.equal(url.searchParams.get("store_id"),"eq."+storeId);categoryPhoto=body.photo;calls.push({key:"category_cover",body});data={id:categoryId};}
 else if(key==="public_catalog_window"){calls.push({key,body});data={id:storeId,slug:store.slug,theme:store.published,sales_mode:"catalog",categories:["Casa"],categoryPhotos:categoryPhoto?{Casa:categoryPhoto}:{},products,hasMore:false};}
 else if(key==="stores"){data=url.searchParams.get("select")==="published"?{published:store.published}:[store];}
 else data=({user:owner,subscriptions:[{store_id:storeId,status:"active",paid_until:"2099-01-01"}],control_account_allowed:true,merchant_paid_access:true,merchant_billing_locked:false,merchant_plan_limits:{maxProducts:100,maxPhotos:6,productCount:4},products,categories:[{id:categoryId,name:"Casa",photo:categoryPhoto}],merchant_coupons:[]})[key]??[];
 res.end(JSON.stringify(data));
});
const rows=[];
(async()=>{
 await fs.mkdir(out,{recursive:true});await new Promise(r=>mock.listen(0,"127.0.0.1",r));
 server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4293","--strictPort"],{stdio:"inherit",env:{...process.env,VITE_SUPABASE_URL:"http://127.0.0.1:"+mock.address().port,VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"}});
 for(let i=0;i<150;i++){if(await fetch(base).then(r=>r.ok,()=>false))break;if(i===149)throw Error("Vite não iniciou");await new Promise(r=>setTimeout(r,200));}
 browser=await chromium.launch({headless:true});
 for(const width of [360,390,768,1024,1358,1440,1920]){
  store={id:storeId,slug:"aparencia-fixture",owner_id:owner.id,onboarding_step:7,sales_mode:"catalog",suspended_at:null,draft:structuredClone(initial),published:structuredClone(initial)};revision=0;calls=[];failSave=false;categoryPhoto=null;failUpload=false;
  const ctx=await browser.newContext({viewport:{width,height:width===1358?1416:900},hasTouch:width<1024,reducedMotion:"reduce",...(width===390?{recordVideo:{dir:path.resolve(out,"video"),size:{width:390,height:900}}}:{})});
  const page=await ctx.newPage(),row={width,ok:false,errors:[],stages:[]};page.setDefaultTimeout(12000);page.on("pageerror",e=>row.errors.push(e.message));
  await page.addInitScript(user=>localStorage.setItem("sb-127-auth-token",JSON.stringify({access_token:"test-token",token_type:"bearer",refresh_token:"test",expires_at:Math.floor(Date.now()/1000)+3600,user})),owner);
  await page.route("**/api/**",async r=>{const url=new URL(r.request().url());if(url.pathname.includes("/media")){return r.fulfill(failUpload?{status:400,json:{message:"Falha de upload simulada"}}:{json:{url:uploadUrl,path:uploadUrl}});}return r.fulfill({status:503,json:{message:"Fixture isolada"}});});
  const root=page.locator(".sc-editor"),live=page.locator('[slot="public-preview"]');
  const snap=async name=>{await page.screenshot({path:path.join(out,width+"-"+name+".png"),fullPage:true,animations:"disabled"});row.stages.push(name);};
  const choose=async label=>{if(width<1024){await page.locator(".pt-editor-group-trigger").click();await page.getByRole("dialog",{name:"Seções de aparência"}).getByRole("button",{name:new RegExp("^"+label)}).click();}else await page.getByRole("navigation",{name:"Seções de aparência",exact:true}).getByRole("button",{name:new RegExp("^"+label)}).click();};
  const layout=async(name,id)=>{await choose("Layout da loja");await page.getByRole("radio",{name,exact:true}).check();await live.locator('[data-storefront="'+id+'"]').first().waitFor();};
  const measure=async()=>{const sizes=await root.evaluate(e=>({scroll:e.scrollWidth,client:e.clientWidth,doc:document.documentElement.scrollWidth,viewport:innerWidth}));assert.ok(sizes.scroll<=sizes.client+1,JSON.stringify(sizes));assert.ok(sizes.doc<=sizes.viewport+1,JSON.stringify(sizes));};
  try{
   await page.goto(base+"/painel?secao=configuracao");await page.getByRole("group",{name:"Layout da vitrine",exact:true}).waitFor({timeout:30000});await live.locator('[data-storefront="classico"]').first().waitFor();
   await page.evaluate(()=>document.fonts.ready);assert.match(await root.evaluate(e=>getComputedStyle(e).fontFamily),/Inter/);await measure();await snap("01-layout");
   if(width<1024){await page.locator(".pt-editor-group-trigger").click();await page.getByRole("dialog",{name:"Seções de aparência"}).waitFor();await snap("02-sheet");await page.keyboard.press("Escape");await page.getByRole("dialog",{name:"Seções de aparência"}).waitFor({state:"hidden"});}
   await layout("Moda","colecoes");await snap("03-segmentos");await layout("Catálogo clássico","classico");
   await choose("Página inicial");await page.getByRole("radio",{name:"3 colunas",exact:true}).check();await page.getByLabel("Título dos departamentos",{exact:true}).fill("Departamentos de teste");await snap("04-classico");
   await layout("Vitrine V2","vitrine2");await choose("Página inicial");await page.getByLabel("Mensagem da faixa superior",{exact:true}).fill("Coleção de teste");
   const banner=page.getByRole("region",{name:"1. Banner principal (topo)",exact:true});
   const desktop= banner.locator('[data-device="desktop"]'), mobile=banner.locator('[data-device="mobile"]');
   uploadUrl="/brand/katalu-horizontal.webp?fixture=desktop";await desktop.locator('input[type="file"]').setInputFiles("public/brand/katalu-horizontal.webp");await desktop.getByRole("img").first().waitFor();
   uploadUrl="/brand/katalu-horizontal.webp?fixture=mobile";await mobile.locator('input[type="file"]').setInputFiles("public/brand/katalu-horizontal.webp");await mobile.getByRole("img").first().waitFor();
   await page.getByLabel("Título dos departamentos",{exact:true}).fill("Categorias de teste");
   const cover=page.locator(".pt-editor-category:visible").filter({hasText:"Casa"});uploadUrl="/brand/katalu-horizontal.webp?fixture=cover";await cover.locator('input[type="file"]').setInputFiles("public/brand/katalu-horizontal.webp");await cover.getByText("Capa personalizada",{exact:true}).waitFor();assert.equal(categoryPhoto,uploadUrl);
   await snap("05-vitrine2");
   await choose("Cores");await page.getByRole("button",{name:"Lavanda",exact:true}).click();await page.getByRole("textbox",{name:"Código HEX de Principal",exact:true}).fill("#6441db");await page.getByRole("textbox",{name:"Código HEX de Principal",exact:true}).blur();await snap("06-cores");
   await choose("Tipografia e estilo");await page.locator('input[name="storefront-font"]').last().check();await page.getByLabel("Contorno dos cards").selectOption("lg");await snap("07-tipografia");
   await choose("Logo e banners");await snap("08-imagens");const logo=page.getByLabel("Enviar logo",{exact:true});failUpload=true;uploadUrl="/brand/katalu-horizontal.webp";await logo.setInputFiles("public/brand/katalu-horizontal.webp");await page.getByText(/Falha de upload simulada|Não foi possível enviar/).first().waitFor();await snap("09-erro-upload");failUpload=false;await logo.setInputFiles("public/brand/katalu-horizontal.webp");await page.getByRole("button",{name:"Remover logo",exact:true}).waitFor();await snap("10-upload");
   await choose("Compra e exibição");await page.getByLabel("Mostrar busca",{exact:true}).uncheck();await page.getByLabel("Barra de aviso (opcional)",{exact:true}).fill("Aviso da loja");await snap("11-exibicao");
   await choose("Identificação");await page.getByLabel("Nome",{exact:true}).fill("Vitrine revisada "+width);await snap("12-identificacao");await measure();
   await page.addScriptTag({content:axe.source});row.axe=await page.evaluate(async()=>{const r=await axe.run(document.querySelector("[data-ui-island]").shadowRoot.querySelector(".ui-root"),{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}});return r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}));});
   failSave=true;await page.getByRole("button",{name:"Salvar rascunho",exact:true}).click();await page.getByText("Não foi possível concluir. Confira o aviso e tente novamente.",{exact:true}).waitFor();assert.equal(store.draft.name,initial.name);assert.equal(await page.getByLabel("Nome",{exact:true}).inputValue(),"Vitrine revisada "+width);await snap("13-erro-salvar");
   failSave=false;await page.getByRole("button",{name:"Salvar rascunho",exact:true}).click();await page.getByText("Rascunho salvo com sucesso",{exact:true}).waitFor();assert.equal(store.draft.name,"Vitrine revisada "+width);assert.equal(store.draft.settingsByLayout.classico.departmentTitle,"Departamentos de teste");assert.equal(store.draft.settingsByLayout.vitrine2.heroDesktop,"/brand/katalu-horizontal.webp?fixture=desktop");assert.equal(store.draft.settingsByLayout.vitrine2.heroMobile,"/brand/katalu-horizontal.webp?fixture=mobile");assert.equal(store.draft.palette.primary,"#6441db");assert.equal(store.draft.radius,"lg");assert.equal(store.draft.settings.showSearch,false);assert.equal(store.published.name,initial.name);await snap("14-rascunho");
   await page.reload();await page.getByRole("radio",{name:"Vitrine V2",exact:true}).waitFor();assert.equal(await page.getByRole("radio",{name:"Vitrine V2",exact:true}).isChecked(),true);
   await choose("Identificação");assert.equal(await page.getByLabel("Nome",{exact:true}).inputValue(),"Vitrine revisada "+width);await choose("Página inicial");assert.equal(await page.getByLabel("Mensagem da faixa superior",{exact:true}).inputValue(),"Coleção de teste");
   if(width>=1024)await page.getByRole("button",{name:"Desktop",exact:true}).click();
   const expectedBanner=width>=1024?"fixture=desktop":"fixture=mobile";await live.locator("img[src*=\""+expectedBanner+"\"]").first().waitFor();
   await page.getByRole("button",{name:"Publicar alterações",exact:true}).click();await page.getByText("Publicado com sucesso",{exact:true}).waitFor();assert.deepEqual(store.published,store.draft);await snap("15-publicado");
   await page.goto(base+"/loja/"+store.slug);await page.locator('[data-storefront="vitrine2"]').first().waitFor();await page.getByText("Coleção de teste",{exact:true}).first().waitFor();await page.locator("img[src*=\""+expectedBanner+"\"]").first().waitFor();assert.ok(calls.some(c=>c.key==="public_catalog_window"));await snap("16-loja-publicada");assert.deepEqual(row.errors,[]);assert.deepEqual(row.axe,[]);row.ok=true;
  }catch(e){row.error=String(e.stack||e);console.error("APPEARANCE_FAILURE",width,row.error);await page.screenshot({path:path.join(out,width+"-failure.png"),fullPage:true}).catch(()=>{});}
  finally{row.calls=calls.map(c=>c.key);rows.push(row);await fs.writeFile(path.join(out,"report.json"),JSON.stringify(rows,null,2));await ctx.close();}
 }
 console.log("APPEARANCE_REPORT",JSON.stringify(rows));if(rows.length!==7||rows.some(r=>!r.ok))process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{await browser?.close();server?.kill();mock.close();});
