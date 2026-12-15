const assert=require("node:assert/strict");
const axe=require("axe-core");

/** Fixture only: backend authentication is verified separately. */
async function checkMarketplaceWorkspace(page,base,width,storeId){
 const pattern="**/api/integrations/status?**";
 let outcome="ok",requests=0;
 const row=(channel,overrides={})=>({channel,readiness:"not_homologated",localConnection:"none",listings:0,activeListings:0,pendingJobs:0,reviewJobs:0,...overrides});
 const fixture={version:1,storeId,environment:"production",channels:[
  row("mercado_livre",{listings:2,activeListings:1,pendingJobs:1}),row("shopee",{listings:null,activeListings:null,localConnection:"unknown",pendingJobs:null,reviewJobs:null}),row("tiktok_shop")]};
 await page.route(pattern,route=>{
  const request=route.request(),url=new URL(request.url());
  assert.equal(request.method(),"GET");assert.equal(request.headers().authorization,"Bearer test-token");
  assert.equal(url.searchParams.get("view"),"marketplaces");assert.equal(url.searchParams.get("storeId"),storeId);
  requests++;
  return outcome==="denied"?route.fulfill({status:403,json:{message:"denied"}}):
   route.fulfill({json:outcome==="foreign"?{...fixture,storeId:"another-store"}:fixture});
 });
 try{
  await page.goto(base+"/painel?secao=marketplaces");
  const workspace=page.getByRole("region",{name:"Venda em outros canais",exact:true});
  const channels=workspace.getByRole("region",{name:"Canais de venda em breve"});
  await channels.waitFor();
  assert.equal(await channels.getByRole("article").count(),3);
  for(const label of ["Mercado Livre","Shopee","TikTok Shop"])await channels.getByRole("heading",{name:label,exact:true}).waitFor();
  assert.equal(await channels.getByText("Em breve",{exact:true}).count(),3);
  await channels.getByText("Não foi possível consultar a conexão",{exact:true}).waitFor();
  assert.equal(await workspace.getByRole("button",{name:"Conectar",exact:true}).count(),0);
  await workspace.getByRole("heading",{name:"Prepare seus produtos",exact:true}).waitFor();
  assert.equal(await workspace.getByRole("link",{name:"Revisar meus produtos"}).count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  const geometry=await channels.getByRole("article").evaluateAll(cards=>cards.map(card=>{
   const button=card.querySelector("button"), first=card.firstElementChild;
   const bounds=button.getBoundingClientRect(), style=getComputedStyle(button);
   return {height:bounds.height,display:style.display,background:style.backgroundColor,border:parseFloat(style.borderTopWidth),gap:parseFloat(getComputedStyle(card).rowGap),titleBeforeAction:first.getBoundingClientRect().bottom<=bounds.top};
  }));
  assert.ok(geometry.every(g=>g.height>=44&&["inline-flex","flex"].includes(g.display)&&g.background!=="rgba(0, 0, 0, 0)"&&g.border>=1&&g.gap>=12&&g.titleBeforeAction),JSON.stringify(geometry));
  await page.addScriptTag({content:axe.source});
  assert.deepEqual(await workspace.evaluate(async node=>(await axe.run(node)).violations.map(item=>({id:item.id,nodes:item.nodes.map(n=>n.target)}))),[]);
  if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+"/marketplaces-"+width+".png",fullPage:true});
  const details=channels.getByRole("button",{name:"Ver detalhes de Shopee",exact:true});
  await details.click();const dialog=page.getByRole("dialog",{name:"Shopee",exact:true});await dialog.waitFor();
  await dialog.getByText("Não foi possível conferir os anúncios agora.",{exact:false}).waitFor();
  assert.equal(await dialog.getByText("Indisponível",{exact:true}).count(),0);
  assert.equal(await dialog.getByRole("button",{name:"Conectar",exact:true}).count(),0);
  assert.deepEqual(await dialog.evaluate(async node=>(await axe.run(node)).violations.map(item=>({id:item.id,nodes:item.nodes.map(n=>n.target)}))),[]);
  if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+"/marketplaces-detalhes-"+width+".png",fullPage:true});
  await page.keyboard.press("Escape");await dialog.waitFor({state:"hidden"});
  // Radix returns focus after closing; require the actual trigger to regain it.
  await page.waitForFunction(()=>document.activeElement?.getAttribute("aria-label")==="Ver detalhes de Shopee");
  assert.equal(await details.evaluate(el=>el===document.activeElement),true);
  const reload=workspace.getByRole("button",{name:"Atualizar",exact:true});
  assert.ok(await reload.evaluate(el=>el.getBoundingClientRect().height>=44&&el.scrollWidth<=el.clientWidth),"Atualizar precisa caber no botão");
  outcome="denied";await reload.click();await workspace.getByText("Não foi possível carregar os canais. Clique em Atualizar para tentar novamente.",{exact:true}).waitFor();
  assert.equal(await channels.count(),0);
  outcome="foreign";await reload.click();await workspace.getByText("Não foi possível carregar os canais. Clique em Atualizar para tentar novamente.",{exact:true}).waitFor();
  assert.equal(await channels.count(),0);
  outcome="ok";await reload.click();await channels.waitFor();assert(requests>=4);
  await channels.getByRole("button",{name:"Ver detalhes de Mercado Livre",exact:true}).click();
  const confirmed=page.getByRole("dialog",{name:"Mercado Livre",exact:true});
  await confirmed.getByText("Anúncios cadastrados",{exact:true}).waitFor();
  await confirmed.getByText("A situação atual dos anúncios ainda não foi confirmada",{exact:false}).waitFor();
  await confirmed.getByRole("button",{name:"Entendi",exact:true}).click();
  await confirmed.waitFor({state:"hidden"});
  assert.equal(await workspace.getByText("Registros da sua loja",{exact:true}).count(),0);
  await workspace.getByRole("link",{name:"Revisar meus produtos"}).click();
  await page.waitForURL(url=>url.searchParams.get("secao")==="produtos");
 }finally{await page.unroute(pattern);}
}
/** Launch contract: old channel URLs cannot trigger marketplace requests.
 * Retain the full workspace fixture above for a future explicit reactivation.
 */
async function checkMarketplaceStandby(page,base,width){
 const pattern="**/api/integrations/status?**";
 let requests=0;
 await page.route(pattern,route=>{
  if(new URL(route.request().url()).searchParams.get("view")==="marketplaces")requests++;
  return route.fallback();
 });
 try{
  await page.goto(base+"/painel?secao=marketplaces");
  await page.locator(".katalu-admin[data-kind=merchant]").waitFor();
  await page.waitForFunction(()=>!document.body.textContent.includes("Carregando lojas"));
  await page.getByRole("heading",{name:"Visão geral",exact:true}).first().waitFor();
  // Follow the actual responsive shell, including the 768px tablet.
  const toggle=page.getByRole("button",{name:"Menu",exact:true});
  if(await toggle.isVisible()){await toggle.click();await page.getByRole("dialog",{name:"Navegação da loja"}).waitFor();}
  const nav=page.getByRole("navigation",{name:"Operação da loja"});
  await nav.waitFor();
  assert.equal(await nav.locator('a[href*="secao=marketplaces"]').count(),0);
  assert.equal(await page.getByRole("region",{name:"Venda em outros canais",exact:true}).count(),0);
  assert.equal(requests,0,"standby must not request marketplace status");
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  await page.addScriptTag({content:axe.source});
  assert.deepEqual(await nav.evaluate(async node=>(await axe.run(node)).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))),[]);
 }finally{await page.unroute(pattern);}
}
module.exports={checkMarketplaceWorkspace,checkMarketplaceStandby};
