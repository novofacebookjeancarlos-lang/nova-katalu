const assert=require("node:assert/strict");
const rpc=(calls,key)=>calls.filter(c=>c.key===key);
const variant=(data,id)=>data.products.flatMap(p=>p.variants).find(v=>v.id===id);
const stockTable=page=>page.getByRole("table",{name:"Saldos por variação"});
async function stockBalance(page,sku,balance){
 const row=stockTable(page).getByRole("row").filter({hasText:sku});
 await row.getByText(balance+" un.",{exact:true}).waitFor();
}
async function stockWriteJourney(page,data,calls,ready,capture){
 const beforeP=variant(data,"variant-1").stock,beforeM=variant(data,"variant-2").stock;
 await stockBalance(page,"LINHO-P",beforeP);await stockBalance(page,"LINHO-M",beforeM);
 await page.getByRole("button",{name:"Registrar movimentação",exact:true}).click();
 const dialog=page.getByRole("dialog",{name:"Movimentar estoque"});await dialog.waitFor();
 const search=dialog.getByRole("searchbox",{name:"Pesquisar produto ou variação"});
 await search.fill("LINHO-P");await dialog.getByRole("checkbox",{name:"Selecionar resultados",exact:true}).check();
 await search.fill("LINHO-M");await dialog.getByRole("checkbox",{name:"Selecionar resultados",exact:true}).check();
 await dialog.getByText("2 selecionada(s) · 1 resultado(s)",{exact:true}).waitFor();
 await dialog.getByLabel("Quantidade por variação").fill("2");await dialog.getByLabel("Motivo").fill("Reposição QA");
 data.stockFailAfterCommit="variant-2";
 await dialog.getByRole("button",{name:"Registrar movimentação",exact:true}).click();
 await dialog.getByRole("alert").filter({hasText:"Tente novamente para retomar"}).waitFor();
 assert.equal(rpc(calls,"adjust_catalog_stock_with_operation").length,2);
 assert.equal(variant(data,"variant-1").stock,beforeP+2);assert.equal(variant(data,"variant-2").stock,beforeM+2);
 assert.equal(await dialog.getByLabel("Quantidade por variação").isDisabled(),true);
 await capture("lote-resposta-perdida");
 await dialog.getByRole("button",{name:"Retomar movimentação",exact:true}).click();
 await dialog.waitFor({state:"hidden"});
 const writes=rpc(calls,"adjust_catalog_stock_with_operation");
 assert.equal(writes.length,3);assert.deepEqual(writes[1].p,writes[2].p);assert.notEqual(writes[0].p.operation_id,writes[1].p.operation_id);
 assert.equal(data.stock_adjustments.filter(x=>x.reason==="Reposição QA").length,2);
 await ready(page,"estoque");
 await stockBalance(page,"LINHO-P",beforeP+2);await stockBalance(page,"LINHO-M",beforeM+2);
 const history=page.getByRole("table",{name:"Movimentações recentes"});await history.getByText("Reposição QA",{exact:true}).first().waitFor();assert.equal(await history.getByText("Reposição QA",{exact:true}).count(),2);
 await capture("lote-persistido");
 await page.getByRole("button",{name:"Registrar movimentação",exact:true}).click();await dialog.waitFor();
 await dialog.getByRole("searchbox",{name:"Pesquisar produto ou variação"}).fill("LINHO-M");await dialog.getByRole("checkbox",{name:"Selecionar resultados",exact:true}).check();
 await dialog.getByLabel("Tipo",{exact:true}).selectOption("out");await dialog.getByLabel("Quantidade por variação").fill(String(beforeM+3));await dialog.getByLabel("Motivo").fill("Saída insuficiente QA");
 await dialog.getByRole("button",{name:"Registrar movimentação",exact:true}).click();await dialog.getByRole("alert").filter({hasText:"Tente novamente para retomar"}).waitFor();
 assert.equal(variant(data,"variant-2").stock,beforeM+2);assert.equal(data.stock_adjustments.filter(x=>x.reason==="Saída insuficiente QA").length,0);
 await dialog.getByRole("button",{name:"Fechar e retomar depois",exact:true}).click();await dialog.waitFor({state:"hidden"});
 return {batch:true,selectionAcrossSearch:true,retrySameOperation:true,ambiguousCommitNoDoubleWrite:true,historyAfterReload:true,insufficientStock:true};
}
async function orderWriteJourney(page,data,calls,ready,capture){
 const order=data.orders.find(x=>x.id==="order-1"),before=variant(data,"variant-1").stock,finance=data.catalog_finance_summary.revenue_cents;
 const open=page.getByRole("button",{name:"Ver pedido de Carla Teste"}),dialog=page.getByRole("dialog",{name:"Pedido #1008"});
 await open.click();await dialog.getByRole("button",{name:"Venda realizada",exact:true}).click();await dialog.getByRole("heading",{name:"Confirmar esta venda?"}).waitFor();
 data.orderWriteControl={failNext:true};await dialog.getByRole("button",{name:"Confirmar venda",exact:true}).click();await dialog.getByRole("alert").waitFor();
 assert.equal(order.confirmed_at,null);assert.equal(variant(data,"variant-1").stock,before);assert.equal(data.catalog_finance_summary.revenue_cents,finance);
 await capture("confirmacao-recusada");
 let release;data.orderWriteControl={hold:new Promise(r=>{release=r;})};
 try{
  const request=page.waitForRequest(r=>r.url().endsWith("/rpc/confirm_whatsapp_order")&&r.method()==="POST");
  await dialog.getByRole("button",{name:"Tentar novamente",exact:true}).evaluate(b=>{b.click();b.click();});await request;
  const saving=dialog.getByRole("button",{name:"Salvando…",exact:true});await saving.waitFor();assert.equal(await saving.isDisabled(),true);assert.equal(rpc(calls,"confirm_whatsapp_order").length,2);
  assert.equal(order.confirmed_at,null,"no optimistic confirmation before response");
  await page.keyboard.press("Escape");assert.equal(await dialog.isVisible(),true);
  await capture("confirmando");
 }finally{release();data.orderWriteControl.hold=undefined;}
 await dialog.getByRole("heading",{name:"Venda registrada",exact:true}).waitFor();
 assert.equal(rpc(calls,"confirm_whatsapp_order").length,2);assert.equal(variant(data,"variant-1").stock,before-1);assert.equal(data.catalog_finance_summary.revenue_cents,finance+order.total_cents);
 await dialog.getByRole("button",{name:"Voltar aos pedidos",exact:true}).click();await dialog.waitFor({state:"hidden"});
 await ready(page,"pedidos");const row=page.getByRole("table",{name:"Lista de pedidos"}).getByRole("row").filter({hasText:"Carla Teste"});await row.getByText("Venda realizada",{exact:true}).waitFor();
 await open.click();await dialog.getByRole("button",{name:"Venda não realizada",exact:true}).click();await dialog.getByRole("heading",{name:"Marcar venda não realizada?"}).waitFor();
 await dialog.getByRole("button",{name:"Confirmar cancelamento",exact:true}).click();await dialog.getByRole("heading",{name:"Pedido atualizado",exact:true}).waitFor();
 assert.equal(rpc(calls,"cancel_whatsapp_order").length,1);assert.equal(variant(data,"variant-1").stock,before);assert.equal(data.catalog_finance_summary.revenue_cents,finance);
 await dialog.getByRole("button",{name:"Voltar aos pedidos",exact:true}).click();await dialog.waitFor({state:"hidden"});
 await ready(page,"pedidos");await row.getByText("Venda não realizada",{exact:true}).waitFor();await capture("pedido-cancelado-persistido");
 return {confirmationError:true,duplicateSubmit:true,noOptimisticConfirmation:true,confirmedAfterReload:true,cancelAfterReload:true,stockAndRevenueContract:true};
}
module.exports={stockWriteJourney,orderWriteJourney};
