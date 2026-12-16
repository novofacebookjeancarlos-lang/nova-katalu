const {chromium}=require("playwright");
const axe=require("axe-core");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const {mkdir,writeFile}=require("node:fs/promises");
const path=require("node:path");
const out=process.env.FOUNDATION_EVIDENCE||"artifacts/ui-foundation";
const url="http://127.0.0.1:4271/tests/fixtures/ui-foundation.html";
async function ready(){
  for(let i=0;i<100;i++){try{if((await fetch(url)).ok)return;}catch{} await new Promise(r=>setTimeout(r,250));}
  throw Error("Catálogo interno indisponível");
}
async function metrics(page){
  return page.locator(".ui-root").evaluate(root=>{
    const button=root.querySelector('.ui-button[data-variant="primary"]'),input=root.querySelector('input.ui-input');
    const computed=e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect();return {color:s.color,bg:s.backgroundColor,font:s.fontSize,padding:s.padding,border:s.borderColor,width:r.width,height:r.height};};
    return {button:computed(button),input:computed(input),rootWidth:root.clientWidth,scrollWidth:root.scrollWidth,viewport:document.documentElement.clientWidth,documentWidth:document.documentElement.scrollWidth};
  });
}
async function touch(page){
  return page.locator(".ui-root").evaluate(root=>[...root.querySelectorAll('button,summary,input.ui-input,select.ui-input,textarea.ui-input,label.ui-choice')].filter(e=>e.getClientRects().length).map(e=>({label:e.textContent.trim()||e.getAttribute("aria-label")||e.tagName,width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height})).filter(e=>e.width<44||e.height<44));
}
async function axeAudit(page){
  await page.addScriptTag({content:axe.source});
  const result=await page.evaluate(async()=>window.axe.run({runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}}));
  return result.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)}));
}
async function checkPalette(page){
  const before=await metrics(page);
  await page.locator(".ui-root").evaluate(el=>el.style.setProperty("--ui-color-brand","#234c9e"));
  await page.locator(".ui-root").evaluate(async el=>{await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);});
  const after=await metrics(page);
  assert.notEqual(after.button.bg,before.button.bg,"paleta não aplicada");
  for(const k of ["padding","width","height","font"])assert.equal(after.button[k],before.button[k],"paleta mudou "+k);
  await page.locator(".ui-root").evaluate(el=>el.style.removeProperty("--ui-color-brand"));
}
async function checkIsolation(page){
  const before=await metrics(page);
  const hostile=await page.addStyleTag({content:'button,input,select,textarea,.ui-button,.ui-input,.ui-root{color:red!important;background:lime!important;font-size:40px!important;padding:80px!important;border:12px solid red!important} .vt-field{display:none!important}'});
  const after=await metrics(page);
  assert.deepEqual(after,before,"CSS legado atravessou a ilha");
  await hostile.evaluate(e=>e.remove());
}
// Exercise the real primitive with normal motion, independent of network timing.
async function checkButtonStateContrast(page){
  const result=await page.getByRole("button",{name:"Novo produto"}).evaluate(async source=>{
    const button=source.cloneNode(true);
    source.after(button);
    const samples=[];
    const luminance=color=>{
      const channels=color.match(/\d+(?:\.\d+)?/g).slice(0,3).map(Number).map(v=>{
        const s=v/255;return s<=0.04045?s/12.92:((s+0.055)/1.055)**2.4;
      });
      return channels[0]*0.2126+channels[1]*0.7152+channels[2]*0.0722;
    };
    const sample=(variant,state,disabled)=>{
      const style=getComputedStyle(button),foreground=style.color,background=style.backgroundColor;
      const a=luminance(foreground),b=luminance(background);
      samples.push({variant,state,disabled,foreground,background,ratio:(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05)});
    };
    try{
      for(const variant of ["primary","secondary","danger"]){
        for(const [state,disabled] of [["idle",true],["idle",false],["busy",true],["idle",false],["success",false],["idle",false],["error",false],["idle",true]]){
          button.dataset.variant=variant;button.dataset.state=state;button.disabled=disabled;
          sample(variant,state,disabled);
          for(let frame=0;frame<30;frame++){
            await new Promise(requestAnimationFrame);
            sample(variant,state,disabled);
            if(!button.getAnimations().some(a=>a instanceof CSSTransition&&a.playState==="running"))break;
          }
        }
      }
      return samples;
    }finally{button.remove();}
  });
  assert.deepEqual(result.filter(s=>s.ratio<4.5),[],"Contraste WCAG AA durante todos os estados e transições do Button");
  console.log("BUTTON_STATE_CONTRAST_PASS",JSON.stringify({samples:result.length,minimum:Math.min(...result.map(s=>s.ratio))}));
}
async function checkInteraction(page){
  const root=page.locator(".ui-root");
  await root.getByRole("textbox",{name:"Nome",exact:true}).fill("Camiseta");
  await root.getByRole("button",{name:"Validar demonstração"}).click();
  await root.getByText("Demonstração concluída").waitFor();
  await root.getByRole("textbox",{name:"Nome",exact:true}).fill("");
  await root.getByRole("button",{name:"Validar demonstração"}).click();
  const field=root.getByRole("textbox",{name:"Nome",exact:true});
  assert.equal(await field.getAttribute("aria-invalid"),"true");
  assert.match(await field.getAttribute("aria-describedby"),/-hint.*-error/);
  const number=root.getByRole("textbox",{name:"Quantidade",exact:true});
  await number.fill("123");await number.fill("");assert.equal(await number.inputValue(),"");
  await root.getByRole("searchbox",{name:"Buscar pedidos"}).fill("Inexistente");
  await root.getByText("Nenhum pedido encontrado").waitFor();
  await root.getByRole("button",{name:"Limpar filtros"}).click();
  await root.getByRole("tab",{name:"Carregando"}).click();
  await root.locator(".ui-skeleton-group").waitFor({state:"visible"});
  await root.getByRole("tab",{name:"Carregando"}).press("ArrowRight");
  assert.equal(await root.getByRole("tab",{name:"Vazio"}).getAttribute("aria-selected"),"true");
  await root.getByRole("button",{name:"Pedidos",exact:true}).click();
  await root.getByRole("heading",{name:"Pedidos",level:1}).waitFor();
  await root.getByRole("button",{name:"Início",exact:true}).click();
  await root.getByRole("heading",{name:"Visão geral",level:1}).waitFor();
  const button=root.getByRole("button",{name:"Novo produto"});
  await button.focus();await page.keyboard.press("Shift+Tab");await page.keyboard.press("Tab");
  assert.equal(await button.evaluate(e=>{const s=getComputedStyle(e);return s.outlineStyle!=="none"&&parseFloat(s.outlineWidth)>=2;}),true,"foco visível");
  await button.click();
  await root.getByRole("dialog",{name:"Novo produto"}).waitFor();
  assert.equal(await root.locator("dialog").evaluate(d=>d.open),true);
  await page.keyboard.press("Escape");await root.locator("dialog").waitFor({state:"hidden"});
  assert.equal(await button.evaluate(e=>e.getRootNode().activeElement===e),true,"foco não restaurado");
  await root.getByRole("button",{name:"Excluir demonstração"}).click();
  await root.getByRole("dialog",{name:"Confirmar ação"}).waitFor();
  await root.getByRole("button",{name:"Cancelar"}).click();
  await root.locator("dialog").waitFor({state:"hidden"});
}
(async()=>{
  await mkdir(out,{recursive:true});
  const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","--config","tests/fixtures/ui-foundation-vite.config.mjs"],{stdio:"inherit",env:{...process.env,NODE_ENV:"development"}});
  let browser;const evidence=[];
  try{
    await ready();browser=await chromium.launch({headless:true});
    const motionPage=await browser.newPage({viewport:{width:768,height:900},reducedMotion:"no-preference"});
    try{await motionPage.goto(url);await motionPage.getByRole("button",{name:"Novo produto"}).waitFor();await checkButtonStateContrast(motionPage);}
    finally{await motionPage.close();}
    for(const width of [360,390,768,1024,1440,1920]){
      const page=await browser.newPage({viewport:{width,height:900},deviceScaleFactor:1,reducedMotion:"reduce"});
      const errors=[];page.on("pageerror",e=>errors.push(e.message));
      await page.goto(url);await page.getByRole("button",{name:"Novo produto"}).waitFor();
      await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:path.join(out,"viewport-"+width+".png")});await page.screenshot({path:path.join(out,"catalog-"+width+".png"),fullPage:true});
      const m=await metrics(page),small=await touch(page),violations=await axeAudit(page);
      assert(m.scrollWidth<=m.rootWidth+1&&m.documentWidth<=m.viewport+1,JSON.stringify(m));
      assert.deepEqual(small,[],"alvos de toque "+width);
      assert.deepEqual(violations,[],"axe "+width);
      await checkPalette(page);await checkIsolation(page);await checkInteraction(page);
      assert.deepEqual(errors,[],"erros runtime");
      evidence.push({width,metrics:m,touchViolations:small,axeViolations:violations,palette:true,isolation:true,interaction:true});
      await page.screenshot({path:path.join(out,"states-"+width+".png"),fullPage:true});
      await page.close();
    }
  }finally{await writeFile(path.join(out,"report.json"),JSON.stringify(evidence,null,2));if(browser)await browser.close();server.kill();}
  console.log("FOUNDATION_BROWSER_PASS",JSON.stringify(evidence.map(x=>x.width)));
})().catch(e=>{console.error(e);process.exitCode=1;});
