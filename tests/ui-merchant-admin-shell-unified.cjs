const { merchantOverviewFixture } = require("./merchant-overview-fixture.cjs");
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {spawn}=require("node:child_process");
const axe=require("axe-core");

const port=4231, origin="http://127.0.0.1:"+port;
const screenshots=process.env.EVA_VISUAL_DIR||process.env.MIGUEL_SHELL_SCREENSHOTS||"artifacts/miguel/shell-unico";
const widths=process.env.EVA_VIEWPORTS?process.env.EVA_VIEWPORTS.split(",").map(Number):[390,768,1440,1920];
const owner={id:"unified-shell-owner",aud:"authenticated",email:"merchant-fixture@example.test",email_confirmed_at:"2026-12-01T10:00:00Z"};
const cases=[
 {key:"active",label:"Ativa",paid:true,step:7,subscription:"active"},
 {key:"pending-early",label:"Pendente em configuração",paid:false,step:2,subscription:"pending"},
 {key:"pending-late",label:"Pendente após configuração",paid:false,step:7,subscription:"pending"},
 {key:"courtesy",label:"Cortesia",paid:true,step:7,subscription:"trial"},
 {key:"expired",label:"Vencida",paid:false,step:7,subscription:"overdue"},
 {key:"configuring",label:"Em configuração",paid:true,step:3,subscription:"active"},
];
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port",String(port),"--strictPort"],{
 env:{...process.env,VITE_SUPABASE_URL:"https://vitrina-test.supabase.co",VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},stdio:"inherit"
});
async function ready(){
 for(let i=0;i<120&&server.exitCode===null;i++){
  if(await fetch(origin).then(r=>r.ok,()=>false))return;
  await new Promise(resolve=>setTimeout(resolve,200));
 }
 throw Error("Servidor Vite de testes não iniciou");
}
function addFixtures(page,mode,scenario){
 const store={id:"00000000-0000-4000-8000-000000000031",slug:"teste-"+mode,owner_id:owner.id,
  onboarding_step:scenario.step,sales_mode:mode,suspended_at:null,draft:{name:mode==="catalog"?"Catálogo teste":"Loja teste"}};
 return page.route("https://vitrina-test.supabase.co/**",route=>{
  const key=new URL(route.request().url()).pathname.split("/").at(-1);
  const data={
   user:owner,stores:[store],
   subscriptions:[{store_id:store.id,status:scenario.subscription,paid_until:scenario.paid?"2099-01-01":"2026-11-01"}],
   control_account_allowed:true,
   merchant_paid_access:scenario.paid,
   merchant_overview_summary:merchantOverviewFixture(),
   merchant_plan_limits:{maxProducts:100,maxPhotos:5,productCount:0},
   products:[],orders:[],categories:[],
   catalog_finance_summary:{revenue_cents:0,sale_count:0,paid_expenses_cents:0,open_cents:0,overdue_cents:0}
  };
  return route.fulfill({json:data[key]??[]});
 });
}
async function run(){
 await ready();fs.mkdirSync(screenshots,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:["--disable-gpu"]});
 try{
  for(const width of widths){
   let reference=null;
   for(const mode of ["catalog","storefront"]){
    for(const scenario of cases){
     const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
     try{
      await page.addInitScript(user=>localStorage.setItem("sb-vitrina-test-auth-token",JSON.stringify({
       access_token:"test-token",token_type:"bearer",refresh_token:"test",expires_at:Math.floor(Date.now()/1000)+3600,user
      })),owner);
      await addFixtures(page,mode,scenario);
      await page.route("**/api/**",route=>route.fulfill({status:503,json:{message:"Backend financeiro não simulado neste teste visual."}}));
      await page.goto(origin+"/painel?secao=visao-geral");
      await page.locator('.pt-shell[data-kind="merchant"] .pt-shell-main').waitFor();
      await page.waitForFunction(()=>document.querySelector('[data-workspace-loading="false"]')!==null,{timeout:15000});
      const metrics=await page.evaluate(()=>{
       const shell=document.querySelector('.pt-shell[data-kind="merchant"]');
       const rail=shell?.querySelector(".pt-shell-rail");
       const main=shell?.querySelector(".pt-shell-main");
       const page=shell?.querySelector(".pt-shell-page");
       const mobile=shell?.querySelector(".pt-shell-header");
       if(!shell||!rail||!main||!page||!mobile)throw Error("Landmark AdminShell incompleto");
       const computed=getComputedStyle(shell);
       return {
        shell:shell.className,kind:shell.getAttribute("data-kind"),
        rail:rail.className,main:main.className,page:page.className,mobile:mobile.className,
        background:computed.backgroundColor,font:computed.fontFamily,grid:computed.display,
        horizontalOverflow:document.documentElement.scrollWidth-window.innerWidth,
        alternateCount:document.querySelectorAll(".merchant-workspace,.merchant-sidebar,.remote-onboard-rail,.merchant-mobile-nav").length,
        accountLinks:shell.querySelectorAll('a[href="/checkout"]').length,
        groupCount:shell.querySelectorAll('.pt-shell-rail .pt-shell-group').length
       };
      });
      assert.equal(metrics.alternateCount,0,mode+" "+scenario.key+" alternate shell");
      assert.equal(metrics.horizontalOverflow,0,mode+" "+scenario.key+" viewport "+width);
      assert.ok(metrics.accountLinks>=1,mode+" "+scenario.key+" Meu plano disponível");
      assert.ok(metrics.groupCount>=(scenario.paid?3:1),mode+" "+scenario.key+" gated navigation");
      const signature={shell:metrics.shell,kind:metrics.kind,rail:metrics.rail,main:metrics.main,page:metrics.page,
       mobile:metrics.mobile,background:metrics.background,font:metrics.font,grid:metrics.grid};
      if(!reference)reference=signature;
      assert.deepEqual(signature,reference,mode+" "+scenario.key+" precisa usar o mesmo shell em "+width);
      if(scenario.paid){
       await page.waitForFunction(()=>!document.body.textContent.includes("Carregando dados da loja"),{timeout:15000});
       assert.equal(await page.locator(".onboarding-step,.onboarding-final-layout,.onboarding-finish-intro").count(),0,"retired mandatory onboarding mounted");
       assert.equal(await page.getByRole("heading",{name:"Escolha um layout",exact:true}).count(),0,"paid account must not be trapped in old onboarding");
       await page.goto(origin+"/painel?secao=produtos");
       await page.getByRole("heading",{name:"Produtos",exact:true}).first().waitFor();
       assert.equal(await page.locator(".onboarding-step,.onboarding-final-layout").count(),0,"paid account product route gated by old step");
       await page.goto(origin+"/painel?secao=visao-geral");
       await page.locator('.pt-shell[data-kind="merchant"] .pt-shell-main').waitFor();
      }
      if(!scenario.paid){
       await page.getByRole("heading",{name:"Finalize sua assinatura"}).waitFor();
       const spacing=await page.locator(".merchant-status-card").evaluate(card=>{
        const h=card.querySelector("h1"),p=card.querySelector("p"),actions=card.querySelector(".merchant-status-actions");
        if(!h||!p||!actions)throw Error("Status card lacks semantic hierarchy");
        const rect=el=>el.getBoundingClientRect();
        return {titleGap:rect(p).top-rect(h).bottom,actionsGap:rect(actions).top-rect(p).bottom,
         titleSize:parseFloat(getComputedStyle(h).fontSize),descriptionSize:parseFloat(getComputedStyle(p).fontSize),
         descriptionLine:parseFloat(getComputedStyle(p).lineHeight),cardWidth:rect(card).width,
         bodyColor:getComputedStyle(p).color,titleColor:getComputedStyle(h).color,
         padding:parseFloat(getComputedStyle(card).paddingTop),buttons:[...actions.querySelectorAll("a,button")].map(b=>rect(b).height)};
       });
       assert.ok(spacing.titleGap>=8,"Title and description must have breathing room");
       assert.ok(spacing.actionsGap>=16,"Actions must not touch description");
       assert.ok(spacing.titleSize>=22&&spacing.titleSize<=28,"Status title size");
       assert.ok(spacing.descriptionSize>=13&&spacing.descriptionSize<=15&&spacing.descriptionLine>=21,"Readable secondary copy");
       assert.notEqual(spacing.bodyColor,spacing.titleColor,"Secondary description must have distinct hierarchy");
       assert.ok(spacing.cardWidth<=701&&spacing.padding>=20&&spacing.buttons.every(h=>h>=44),"Compact, accessible status card");
       assert.equal(await page.locator(".pt-shell-rail .merchant-upgrade-link").count(),0,
        "Não deve oferecer contratação de adicional pelo menu com acesso negado");
      }
      if(scenario.key==="pending-early"||scenario.key==="pending-late"||scenario.key==="active"){
       await page.addScriptTag({content:axe.source});
       const violations=await page.evaluate(async()=>{
        const audit=await axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}});
        return audit.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}));
       });
       assert.deepEqual(violations,[],"WCAG "+mode+" "+scenario.key+" "+width);
      }
      await page.screenshot({path:path.join(screenshots,mode+"-"+scenario.key+"-"+width+".png"),animations:"disabled",timeout:30000});
      console.log("OK",width,mode,scenario.key,"AdminShell único");
     }finally{await page.close();}
    }
   }
  }
 }finally{await browser.close();}
}
run().catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>server.kill());
