import { chromium } from 'playwright';
import axe from 'axe-core';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const base='http://127.0.0.1:4197',out='eva-visual';
await mkdir(out,{recursive:true});
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','dev','--host','127.0.0.1','--port','4197','--strictPort'],{env:{...process.env,VITE_SUPABASE_URL:'https://vitrina-test.supabase.co',VITE_SUPABASE_PUBLISHABLE_KEY:'test-key'},stdio:'ignore'});
const report=[];let browser;
try{
 for(let i=0;i<100;i++){if(await fetch(base).then(r=>r.ok,()=>false))break;if(i===99)throw Error('local server unavailable');await new Promise(r=>setTimeout(r,250))}
 browser=await chromium.launch();
 for(const width of [390,768,1440]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
  await page.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():new URL(r.request().url()).hostname==='vitrina-test.supabase.co'?r.fulfill({json:{}}):r.abort());
  for(const [name,path,heading] of [['login','/acesso?modo=entrar','Acesse seu painel'],['cadastro','/acesso?modo=cadastro','Crie sua conta'],['recuperar','/acesso?modo=recuperar','Recupere sua senha'],['landing','/','Sua loja online, pronta para vender.']]){
   const result={name,width,errors:[]};report.push(result);
   try{
    await page.goto(base+path);await page.getByRole('heading',{name:heading}).waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:out+'/'+name+'-'+width+'.png',fullPage:true,animations:'disabled'});
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
    if(overflow)result.errors.push('horizontal-overflow');
    await page.addScriptTag({content:axe.source});
    result.axe=await page.evaluate(async()=>{let r=await window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return r.violations.map(v=>({id:v.id,impact:v.impact,targets:v.nodes.map(n=>n.target)}))});
    if(result.axe.length)result.errors.push('axe');
    await page.keyboard.press('Tab');
    result.focus=await page.evaluate(()=>{let el=document.activeElement;if(!el||el===document.body)return {present:false,visible:false};let s=getComputedStyle(el);return {present:true,visible:(s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>0)||s.boxShadow!=='none'}});
    if(!result.focus.present||!result.focus.visible)result.errors.push('keyboard-focus');
   }catch(e){result.errors.push('render-or-assertion-failure');await page.screenshot({path:out+'/'+name+'-'+width+'-failure.png',fullPage:true}).catch(()=>{});}
  }
  await page.close();
 }
}finally{await browser?.close();server.kill();await writeFile(out+'/report.json',JSON.stringify(report,null,2));}
console.log(JSON.stringify(report));
assert.ok(report.length===12&&report.every(r=>!r.errors.length),'Visual/a11y automated gate failed; human review separately required');
