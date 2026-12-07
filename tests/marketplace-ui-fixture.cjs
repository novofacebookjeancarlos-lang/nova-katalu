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
  const workspace=page.getByRole("region",{name:"Gerenciamento multicanal",exact:true});
  const channels=workspace.getByRole("region",{name:"Canais de venda disponíveis para consulta"});
  await channels.waitFor();
  assert.equal(await channels.getByRole("article").count(),3);
  for(const label of ["Mercado Livre","Shopee","TikTok Shop"])await channels.getByRole("heading",{name:label,exact:true}).waitFor();
  assert.equal(await channels.getByText("Em preparação",{exact:true}).count(),3);
  await channels.getByText("Não foi possível consultar a conexão",{exact:true}).waitFor();
  assert.equal(await workspace.getByRole("button",{name:"Conectar",exact:true}).count(),0);
  await workspace.getByRole("heading",{name:"Prepare seus produtos",exact:true}).waitFor();
  assert.equal(await workspace.getByRole("link",{name:"Revisar meus produtos"}).count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  await page.addScriptTag({content:axe.source});
  assert.deepEqual(await workspace.evaluate(async node=>(await axe.run(node)).violations.map(item=>({id:item.id,nodes:item.nodes.map(n=>n.target)}))),[]);
  if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+"/marketplaces-"+width+".png",fullPage:true});
  const details=channels.getByRole("button",{name:"Ver detalhes de Shopee",exact:true});
  await details.click();const dialog=page.getByRole("dialog",{name:"Shopee",exact:true});await dialog.waitFor();
  assert.equal(await dialog.getByText("Indisponível",{exact:true}).count(),4);
  assert.equal(await dialog.getByRole("button",{name:"Conectar",exact:true}).count(),0);
  assert.deepEqual(await dialog.evaluate(async node=>(await axe.run(node)).violations.map(item=>({id:item.id,nodes:item.nodes.map(n=>n.target)}))),[]);
  if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+"/marketplaces-detalhes-"+width+".png",fullPage:true});
  await page.keyboard.press("Escape");await dialog.waitFor({state:"hidden"});
  assert.equal(await details.evaluate(el=>el===document.activeElement),true);
  const reload=workspace.getByRole("button",{name:"Atualizar",exact:true});
  outcome="denied";await reload.click();await workspace.getByText("Não foi possível consultar os canais. Atualize para tentar novamente.",{exact:true}).waitFor();
  assert.equal(await channels.count(),0);
  outcome="foreign";await reload.click();await workspace.getByText("Não foi possível consultar os canais. Atualize para tentar novamente.",{exact:true}).waitFor();
  assert.equal(await channels.count(),0);
  outcome="ok";await reload.click();await channels.waitFor();assert(requests>=4);
  await workspace.getByRole("link",{name:"Revisar meus produtos"}).click();
  await page.waitForURL(url=>url.searchParams.get("secao")==="produtos");
 }finally{await page.unroute(pattern);}
}
module.exports={checkMarketplaceWorkspace};
