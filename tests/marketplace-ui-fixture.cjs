const assert=require("node:assert/strict");
const axe=require("axe-core");

/** Dedicated synthetic viewport journey in the existing UI matrix. */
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
  const table=workspace.getByRole("region",{name:"Marketplaces e situação das conexões"});
  await table.waitFor();
  assert.equal(await table.getByRole("rowheader").count(),3);
  for(const label of ["Mercado Livre","Shopee","TikTok Shop"])await table.getByRole("rowheader",{name:label,exact:true}).waitFor();
  assert.equal(await table.getByText("Não homologado",{exact:true}).count(),3);
  assert.match(await table.getByRole("row").filter({hasText:"Shopee"}).innerText(),/Não foi possível consultar[\s\S]*—/);
  assert.equal(await workspace.getByRole("button",{name:"Conectar",exact:true}).count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  await page.addScriptTag({content:axe.source});
  assert.deepEqual(await workspace.evaluate(async node=>(await axe.run(node)).violations.map(item=>({id:item.id,nodes:item.nodes.map(n=>n.target)}))),[]);
  if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+"/marketplaces-"+width+".png",fullPage:true});
  const reload=workspace.getByRole("button",{name:"Atualizar",exact:true});
  outcome="denied";await reload.click();await workspace.getByText("Não foi possível consultar os canais. Atualize para tentar novamente.",{exact:true}).waitFor();
  assert.equal(await table.count(),0);
  outcome="foreign";await reload.click();await workspace.getByText("Não foi possível consultar os canais. Atualize para tentar novamente.",{exact:true}).waitFor();
  assert.equal(await table.count(),0);
  outcome="ok";await reload.click();await table.waitFor();assert(requests>=4);
 }finally{await page.unroute(pattern);}
}
module.exports={checkMarketplaceWorkspace};
