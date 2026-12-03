const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const axe = require("axe-core");
const base = "http://127.0.0.1:4195";
const isolated = process.env.PLAN_PREVIEW_ONLY === "true";
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4195","--strictPort"], {
  env: {...process.env,VITE_PERSONALIZED_PLAN_PREVIEW:isolated?"false":"true",VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"}, stdio:"ignore",
});
(async()=>{
  for(let i=0;i<80;i++){
    if(await fetch(base).then(r=>r.ok,()=>false))break;
    if(i===79 || server.exitCode!==null)throw Error("Servidor indisponível");
    await new Promise(r=>setTimeout(r,250));
  }
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
  try{
    for(const width of [390,768,1440,1920]){
      const page=await browser.newPage({viewport:{width,height:1000},reducedMotion:"reduce"});
      await page.route("https://vitrina-test.supabase.co/**",route=>route.fulfill({json:{}}));
      let billingCalls=0;
      await page.route("**/api/billing/start",route=>{billingCalls++;return route.abort()});
      await page.goto(base);
      if(isolated){
        assert.equal(await page.locator("[data-plan-builder]").count(),0);
        await page.goto(base+"/?simulador=1");
      }
      const card=page.locator("[data-plan-builder]");
      await card.getByRole("heading",{name:"Monte seu plano"}).waitFor();
      await page.locator('[data-plan-builder][data-ready="true"]').waitFor();
      await card.getByText("Loja virtual",{exact:true}).click();
      await card.locator("[data-plan-total]").getByText(/19,90/).waitFor();
      await card.getByText("151–500",{exact:true}).click();
      await card.locator("[data-plan-total]").getByText(/22,90/).waitFor();
      await card.getByText("6–10",{exact:true}).click();
      await card.locator("[data-plan-total]").getByText(/23,90/).waitFor();
      assert.match(await card.locator("[data-plan-total]").innerText(),/23,90/);
      await card.getByRole("checkbox").check();
      await card.locator("[data-plan-total]").getByText(/38,70/).waitFor();
      assert.match(await card.locator("[data-plan-total]").innerText(),/38,70/);
      await card.getByRole("button",{name:"Salvar simulação"}).click();
      await card.getByText("Simulação salva neste navegador.").waitFor();
      await page.reload();
      await page.locator('[data-plan-builder][data-ready="true"]').waitFor();
      await card.locator("[data-plan-total]").getByText(/38,70/).waitFor();
      assert.match(await card.locator("[data-plan-total]").innerText(),/38,70/);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      await page.addScriptTag({content:axe.source});
      const violations=await page.evaluate(async()=> (await axe.run("[data-plan-builder]")).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})));
      assert.deepEqual(violations,[]);
      if(isolated){assert.equal(await card.getByRole("link",{name:"Continuar para cadastro"}).count(),0);}
      else{const href=await card.getByRole("link",{name:"Continuar para cadastro"}).getAttribute("href");
      assert.match(href,/simulacao=loja\.500\.10\.10\.3000/);}
      if(process.env.PLAN_SCREENSHOTS)await card.screenshot({path:process.env.PLAN_SCREENSHOTS+"/plan-builder-"+width+".png"});
      assert.equal(billingCalls,0);
      await page.close();
    }
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>server.kill());
