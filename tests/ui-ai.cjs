const { merchantOverviewFixture } = require("./merchant-overview-fixture.cjs");
const {chromium}=require("playwright");
const {readFileSync}=require("node:fs");
const axe=require("axe-core");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const base="http://127.0.0.1:4193";
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4193","--strictPort"],{env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"ignore"});
const shop="10000000-0000-4000-8000-000000000001",actor="10000000-0000-4000-8000-000000000002";
async function ready(){for(let i=0;i<80&&server.exitCode===null;i++){if(await fetch(base).then(r=>r.ok,()=>false))return;await new Promise(r=>setTimeout(r,250));}throw Error("Servidor de teste não iniciou");}
(async()=>{
 await ready();const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
 try{
 for(const width of [1440,1920,768,390]){
  const height=width===390?720:900;
  const page=await browser.newPage({viewport:{width,height}});
  let completeMessage;
  const messagePending=new Promise(resolve=>{completeMessage=resolve;});
  await page.addInitScript(actor=>localStorage.setItem("sb-vitrina-test-auth-token",JSON.stringify({access_token:"fixture-token",token_type:"bearer",refresh_token:"fixture",expires_at:Math.floor(Date.now()/1000)+3600,user:{id:actor,aud:"authenticated",email:"fixture@example.test"}})),actor);
  const store={id:shop,slug:"loja-teste",draft:{name:"Loja Teste",layoutId:"classico"},onboarding_step:7,suspended_at:null,sales_mode:"catalog"};
  const fixtures={merchant_overview_summary:merchantOverviewFixture(),control_account_allowed:true,stores:[store],subscriptions:[{store_id:shop,status:"active",paid_until:"2099-01-01"}],merchant_paid_access:true,products:[],orders:[],categories:[],is_platform_admin:true,has_platform_admin_membership:true,control_stores:[{id:shop,slug:store.slug,email:"fixture@example.test",suspended_at:null,subscription:"active",paid_until:"2099-01-01"}],control_metrics:[{stores_total:1,subscriptions_active:1,paid_revenue_30d_cents:500,paid_charges_30d:1}],admin_events:[]};
  await page.route("https://vitrina-test.supabase.co/**",route=>route.fulfill({json:fixtures[new URL(route.request().url()).pathname.split("/").at(-1)]??false}));
  const data={enabled:true,metered_enabled:true,paid_enabled:true,free_credits:750,balance_credits:0,balance_cents:0,images_left:3,text_left:30,topups_enabled:true,minimum_topup_cents:990,text_cents:5,image_cents:50,history_has_more:true,turns:[{id:"10000000-0000-4000-8000-000000000003",conversation_id:"10000000-0000-4000-8000-000000000004",mode:"assistant",purpose:"chat",prompt:"Conversa recente de teste",state:"complete",reply:"Resposta recente.",proposal:null,has_image:false,charge_cents:0,created_at:"2026-12-01T12:00:00Z",applied_at:null}],targets:{products:[],categories:[]}};
  const settings={metered_enabled:true,weekly_credits:750,enabled:false,paid_enabled:false,topups_enabled:false,pilot_only:true,weekly_images:3,weekly_text:30,daily_global_limit:100,daily_image_limit:20,minimum_topup_cents:990,text_cents:0,image_cents:0};
  const control={summary:{cost_nano_usd:25000000,paid_credits:600,free_credits:50,unknown_costs:0,review_count:0,input_tokens:3000,output_tokens:200,topups_cents:990},settings,configured:true,worker_enabled:false,text_model:"gpt-6-luna",image_model:"gpt-image-2.5-sunburst",pilots:[],turns:[],topups:[]};let created=0,recargas=0,stateDelay=0,initialControlFailure=true;
  await page.route("**/api/ai*",async route=>{
    const req=route.request();
    if(req.method()==="GET"){assert.match(req.headers().authorization,/^Bearer /);
      if(!new URL(req.url()).searchParams.has("attachment"))return route.fulfill({contentType:"image/webp",body:readFileSync("public/brand/katalu-horizontal.webp")});return route.fulfill({contentType:"image/png",body:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aEioAAAAASUVORK5CYII=","base64")});}
    if(req.headers()["content-type"]?.startsWith("multipart/form-data")){
     const raw=req.postDataBuffer().toString("utf8");const payload=raw.match(/name="payload"\r\n\r\n([^\r\n]+)/);assert.ok(payload);const input=JSON.parse(payload[1]);assert.equal(input.shop,shop);assert.equal(input.mode,"studio");assert.match(raw,/name="image"; filename="referencia.png"/);data.turns.push({id:input.id,conversation_id:input.conversation,mode:input.mode,purpose:input.purpose,prompt:input.prompt,state:"complete",reply:"Arte criada usando suas imagens de referência.",proposal:null,has_image:true,attachment_count:1,charge_cents:0,created_at:"2026-12-02T12:00:00Z",applied_at:null});return route.fulfill({json:data});
    }
    const input=req.postDataJSON();
    assert.match(route.request().headers().authorization,/^Bearer /);
    if(input.op==="control_state"){
      if(initialControlFailure){
        return route.fulfill({status:503,json:{error:"Falha simulada"}});
      }
      if(input.shop){assert.equal(input.shop,shop);control.summary.available_credits=9900;}return route.fulfill({json:control});}
    if(input.op==="control_probe")return route.fulfill({json:{models:[{model:control.text_model,available:true,status:200},{model:control.image_model,available:true,status:200}]}});
    if(input.op==="control_save"){Object.assign(settings,input.settings);return route.fulfill({json:control});}
    assert.equal(input.shop,shop);
    if(input.op==="statement")return route.fulfill({json:{has_more:false,entries:[{id:"fixture-credit",kind:"topup",label:"Recarga Pix",created_at:"2026-12-02T12:00:00Z",state:"received",paid_credits:9900,free_credits:0,reserved_credits:0},{id:"fixture-use",kind:"consumption",label:"Cadastro de categoria",created_at:"2026-12-02T12:01:00Z",state:"complete",paid_credits:0,free_credits:27,reserved_credits:0}]}});
    if(input.op==="history"){assert.equal(input.before.id,"10000000-0000-4000-8000-000000000003");data.history_has_more=false;return route.fulfill({json:{history_has_more:false,turns:[{id:"10000000-0000-4000-8000-000000000005",conversation_id:"10000000-0000-4000-8000-000000000006",mode:"assistant",purpose:"chat",prompt:"Conversa antiga recuperada",state:"complete",reply:"Resposta antiga recuperada.",proposal:null,has_image:false,charge_cents:0,created_at:"2026-11-01T12:00:00Z",applied_at:null}]}});}
    if(input.op==="send"&&input.purpose==="logo"){
      if(!input.brief?.segment||!input.brief?.palette)return route.fulfill({status:422,json:{message:"Preencha o segmento e a paleta em Informações da arte. Nenhum crédito foi consumido."}});
      assert.equal(input.mode,"studio");
      data.turns.push({id:input.id,conversation_id:input.conversation,mode:input.mode,purpose:"logo",prompt:input.prompt,state:"complete",reply:"Logo criada para a sua loja.",proposal:null,has_image:true,charge_cents:0,credits_used:50,pricing_version:"v4-fixture",created_at:"2026-12-02T12:03:00Z",applied_at:null});
      return route.fulfill({json:data});
    }
    if(input.op==="send"){await messagePending;data.turns.push({id:input.id,conversation_id:input.conversation,mode:input.mode,purpose:input.purpose,prompt:input.prompt,state:"complete",reply:"Confira a categoria.",proposal:{action:"create_category",name:"Lançamentos"},has_image:false,charge_cents:0,created_at:"2026-12-02T12:00:00Z",applied_at:null});data.text_left--;data.free_credits-=27;data.turns.at(-1).credits_used=27;data.turns.at(-1).free_credits_used=27;return route.fulfill({json:data});}
    if(input.op==="confirm"){created++;data.turns.find(t=>t.id===input.id).applied_at="2026-12-02T12:01:00Z";return route.fulfill({json:data});}
    if(input.op==="topup_start"){recargas++;assert.equal(input.cents,990);return route.fulfill({json:{id:"fixture-topup",amount_cents:990,state:"pending",pix:{id:"pay_fixture",amountCents:990,dueOn:"2099-01-01",expirationDate:"2099-01-01 23:59:59",encodedImage:"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aEioAAAAASUVORK5CYII=",payload:"000201-fixture"}}});}
    if(input.op==="topup_status"){data.balance_cents=990;data.balance_credits=9900;return route.fulfill({json:{id:"fixture-topup",amount_cents:990,state:"received",pix:null}});}
    assert.equal(input.op,"state");
    if(stateDelay)await new Promise(resolve=>setTimeout(resolve,stateDelay));
    return route.fulfill({json:data});
  });
  await page.goto(base+"/painel?secao=ia");
  await page.getByRole("region",{name:"Katálu IA",exact:true}).waitFor();
  assert.equal(await page.locator(".merchant-topbar").count(),0);
  const workspace=await page.locator(".ai-workspace").boundingBox();
  const composer=await page.locator(".ai-composer").boundingBox();
  assert.ok(workspace.y<70 && Math.abs(workspace.y+workspace.height-height)<2);
  const main=await page.locator(".ai-main").boundingBox();
  assert.ok(composer.y+composer.height<=height && composer.width/main.width>.65);
  await page.getByRole("heading",{name:"O que vamos fazer na sua loja hoje?"}).waitFor();
  if(width<=760)await page.getByRole("button",{name:"Abrir histórico de conversas"}).click();
  await page.getByRole("button",{name:"Carregar histórico anterior",exact:true}).click();
  await page.getByRole("button",{name:"Conversa antiga recuperada",exact:true}).click();
  await page.getByText("Resposta antiga recuperada.",{exact:true}).waitFor();
  if(width<=760)await page.getByRole("button",{name:"Abrir histórico de conversas"}).click();
  await page.getByRole("button",{name:"Nova conversa",exact:true}).click();
  const prompt=page.getByRole("textbox",{name:"Mensagem para a Katálu IA"});
  await prompt.fill("Crie a categoria Lançamentos");
  await page.getByRole("button",{name:"Enviar mensagem"}).click();
  await page.getByRole("status").filter({hasText:"Preparando resposta…"}).waitFor();
  assert.equal(await prompt.inputValue(),"");
  assert.equal(await page.locator(".ai-user").filter({hasText:"Crie a categoria Lançamentos"}).count(),1);
  completeMessage();
  await page.getByRole("heading",{name:"Lançamentos",exact:true}).waitFor();
  await page.getByText("3,24 créditos consumidos · 3,24 créditos gratuitos",{exact:true}).waitFor();
  assert.equal(created,0);
  await page.getByRole("button",{name:"Confirmar criação da categoria"}).click();
  await page.getByText("Cadastro concluído.",{exact:true}).waitFor();assert.equal(created,1);
  await page.getByRole("button",{name:/Saldo de IA/}).click();
  const dialog=page.getByRole("dialog",{name:"Recarregar créditos"});await dialog.waitFor();
  await dialog.getByLabel("Valor da recarga (R$)",{exact:true}).fill("9.89");
  assert.ok(await dialog.getByRole("button",{name:/Gerar Pix/}).isDisabled());
  await dialog.getByLabel("Valor da recarga (R$)",{exact:true}).fill("9.90");
  await dialog.getByRole("button",{name:/Gerar Pix/}).click();
  await dialog.getByRole("img",{name:"QR Code Pix da recarga"}).waitFor();assert.equal(recargas,1);
  await dialog.getByRole("button",{name:"Verificar pagamento"}).click();
  await dialog.getByText("Pagamento confirmado",{exact:true}).waitFor();
  await dialog.getByRole("button",{name:"Concluir"}).click();
  await page.getByRole("button",{name:/Saldo de IA.*1\.188/}).waitFor();
  const refresh=page.getByRole("button",{name:"Atualizar saldo e histórico"});
  stateDelay=400;
  await refresh.click();
  await page.getByText("Atualizando saldo…",{exact:true}).waitFor();
  assert.ok(await refresh.isDisabled());
  await page.getByText("Saldo atualizado.",{exact:true}).waitFor();
  data.balance_credits=9896;
  data.turns.at(-1).credits_used=31;
  data.turns.at(-1).paid_credits_used=4;
  await refresh.click();
  await page.getByRole("button",{name:/Saldo de IA.*1\.187,52/}).waitFor();
  await page.getByText("3,72 créditos consumidos · 3,24 créditos gratuitos · 0,48 créditos da carteira",{exact:true}).waitFor();
  stateDelay=0;
  if(width<=760)await page.getByRole("button",{name:"Abrir histórico de conversas"}).click();
  await page.getByRole("button",{name:"Extrato de créditos",exact:true}).click();
  await page.getByRole("heading",{name:"Extrato de créditos",exact:true}).waitFor();
  await page.getByText("+1.188 créditos",{exact:true}).waitFor();
  await page.getByText("−3,24 créditos",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Estúdio de imagens"}).click();
  await page.getByRole("heading",{name:"Vamos criar algo para sua vitrine?"}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  await page.addScriptTag({content:axe.source});await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
  const violations=await page.evaluate(async()=> (await axe.run(document.querySelector(".ai-workspace"))).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})));assert.deepEqual(violations,[]);
  if(process.env.AI_SCREENSHOTS)await page.screenshot({path:process.env.AI_SCREENSHOTS+"/ai-chat-"+width+".png",fullPage:true});
  const photo={name:"referencia.png",mimeType:"image/png",buffer:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aEioAAAAASUVORK5CYII=","base64")};
  await page.locator('input[type="file"][aria-label="Selecionar imagens"]').setInputFiles([photo,photo]);
  await page.getByRole("button",{name:"Remover anexo 2"}).click();
  await page.getByRole("img",{name:"Anexo 1",exact:true}).waitFor();
  await prompt.fill("Crie um banner usando esta foto");
  await page.getByRole("button",{name:"Enviar mensagem"}).click();
  await page.getByText("Arte criada usando suas imagens de referência.",{exact:true}).waitFor();
  await page.getByRole("img",{name:"Referência enviada 1",exact:true}).waitFor();
  const zoom=page.getByRole("button",{name:"Ampliar imagem gerada"});
  await zoom.click();
  const imageModal=page.getByRole("dialog",{name:"Imagem gerada"});
  await imageModal.getByRole("img",{name:"Arte gerada pela inteligência artificial"}).evaluate(image=>image.decode());
  assert.ok(await imageModal.getByRole("link",{name:"Baixar imagem"}).isVisible());
  await page.keyboard.press("Escape");
  await imageModal.waitFor({state:"hidden"});
  // Focus restoration is performed by the dialog close lifecycle, after the overlay is hidden.
  await page.waitForFunction(button=>document.activeElement===button,await zoom.elementHandle());
  assert.ok(await zoom.evaluate(button=>document.activeElement===button));

  if(width<=760)await page.getByRole("button",{name:"Abrir histórico de conversas"}).click();
  await page.getByRole("button",{name:"Nova conversa"}).click();
  if(width<=760)await page.getByRole("button",{name:"Abrir histórico de conversas"}).click();
  await page.getByRole("button",{name:"Crie um banner usando esta foto",exact:true}).click();
  await page.getByRole("img",{name:"Referência enviada 1",exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  if(process.env.AI_SCREENSHOTS)await page.screenshot({path:process.env.AI_SCREENSHOTS+"/ai-attachments-"+width+".png",fullPage:true});
  await page.getByRole("button",{name:"Assistente da loja"}).click();
  await prompt.fill("Crie uma logo para minha loja");
  await page.getByRole("button",{name:"Enviar mensagem"}).click();
  await page.getByRole("alert").filter({hasText:"Nenhum crédito foi consumido."}).waitFor();
  await page.getByLabel("Segmento",{exact:true}).fill("Moda");
  await page.getByLabel("Paleta de cores",{exact:true}).fill("Azul e branco");
  await page.getByRole("button",{name:"Enviar mensagem"}).click();
  await page.getByText("Logo criada para a sua loja.",{exact:true}).waitFor();
  await page.getByText("6 créditos consumidos",{exact:true}).waitFor();
  let releaseLoad;
  const initialLoad = new Promise(resolve => { releaseLoad = resolve; });
  await page.route("**/api/ai*", async route => {
    if (route.request().method() === "POST" && route.request().postDataJSON().op === "control_state") await initialLoad;
    await route.fallback();
  });
  await page.goto(base+"/control?secao=ia");
  await page.getByRole("heading",{name:"Gestão de IA",exact:true}).waitFor();
  await page.getByRole("status",{name:"Carregando configurações da IA"}).waitFor();
  const retry = page.getByRole("button",{name:"Tentar novamente"});
  assert.equal(await retry.count(),0);
  releaseLoad();
  await page.getByRole("heading",{name:"Configurações da IA indisponíveis"}).waitFor();
  initialControlFailure=false;
  await retry.click();
  await page.getByRole("button",{name:"Verificar acesso aos modelos"}).click();
  const pilot = page.getByLabel("Adicionar loja");
  const addPilot = page.getByRole("button",{name:"Adicionar ao piloto"});
  const field = await pilot.boundingBox();
  const action = await addPilot.boundingBox();
  if(width>600){
    assert.ok(Math.abs(field.y-action.y)<2,"Campo e botão do piloto devem ficar alinhados");
    assert.ok(Math.abs(field.height-action.height)<2,"Campo e botão devem ter a mesma altura");
  } else {
    assert.ok(action.y>=field.y+field.height,"No celular, o botão fica abaixo do campo");
  }
  await pilot.focus();
  await pilot.press("Space");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  assert.equal(await pilot.inputValue(),shop);
  assert.equal(await addPilot.isEnabled(),true);
  await page.getByText("gpt-6-luna: acesso confirmado",{exact:true}).waitFor();
  await page.getByRole("heading",{name:"Financeiro da inteligência artificial"}).waitFor();await page.getByLabel("Loja do relatório").selectOption(shop);await page.getByRole("button",{name:"Aplicar filtros"}).click();await page.getByText("Período / loja filtrados",{exact:false}).waitFor();await page.getByRole("button",{name:"Limpar filtros"}).click();await page.getByText("250 créditos de boas-vindas",{exact:true}).waitFor();await page.getByRole("button",{name:"Salvar configurações"}).click();
  await page.getByText("Configurações salvas e auditadas.",{exact:true}).waitFor();assert.equal(settings.weekly_credits,0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  if(process.env.AI_SCREENSHOTS)await page.screenshot({path:process.env.AI_SCREENSHOTS+"/ai-control-"+width+".png",fullPage:true});
  console.log("Katálu IA "+width+"px: criação confirmada, recarga simulada, alternância e Control");
  await page.close();
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.kill());
