const assert=require("node:assert/strict");
const {zipSync,strToU8}=require("fflate");
const {state}=require("./fixtures/merchant-remaining-write-fixture.cjs");
const writes=(calls,key)=>calls.filter(c=>c.key===key);
const button=(p,name)=>p.getByRole("button",{name,exact:true});
async function dismissImportError(page){const notice=page.getByRole("region",{name:"Notificações"}).locator('.pt-feedback-notice[data-kind="error"]');await notice.first().waitFor();while(await notice.count()){await notice.first().getByRole("button",{name:"Fechar notificação"}).click();}await notice.first().waitFor({state:"hidden"});}
async function imported(page,data,calls,ready,capture){
 const s=state(data),before=data.products.length,name="Importado QA",start=writes(calls,"commercial_import_catalog_atomic").length;
 const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3oUAAAAASUVORK5CYII=","base64");
 const manifest={version:1,categories:[{external_id:"qa",name:"Importação QA",image:"foto.png"}],products:[{name,category_external_id:"qa",price:39.9,images:["foto.png"],variants:[{label:"P",stock:3,image:"foto.png"}]}]};
 const file={name:"catalogo-qa.zip",mimeType:"application/zip",buffer:Buffer.from(zipSync({"catalogo.json":strToU8(JSON.stringify(manifest)),"foto.png":png}))};
 const select=async(file)=>{await page.getByLabel("Arquivo de backup",{exact:true}).setInputFiles(file);await page.getByRole("heading",{name:"Arquivo verificado",exact:true}).waitFor();};
 await page.getByLabel("Arquivo de backup",{exact:true}).setInputFiles({name:"invalido.json",mimeType:"application/json",buffer:Buffer.from("{")});await page.getByRole("alert").first().waitFor();assert.equal(writes(calls,"commercial_import_catalog_atomic").length,start);await dismissImportError(page);
 await select(file);s.failImportAfterCommit=true;await button(page,"Importar catálogo").click();await button(page,"Tentar novamente").waitFor();
 assert.equal(data.products.length,before+1);await capture("importacao-resposta-perdida");await dismissImportError(page);
 await button(page,"Tentar novamente").click();await page.getByText("Este arquivo já foi importado nesta loja.",{exact:true}).waitFor();
 assert.equal(writes(calls,"commercial_import_catalog_atomic").length,start+1);assert.equal(data.products.length,before+1);
 await ready(page,"produtos");await page.getByRole("table",{name:"Lista de produtos"}).getByText(name,{exact:true}).waitFor();
 assert.equal(data.products.find(x=>x.name===name).price_cents,3990);assert.equal(data.products.find(x=>x.name===name).variants[0].stock,3);assert.equal(s.staged.size,0);
 await ready(page,"importar");await select(file);await button(page,"Importar catálogo").click();await page.getByText("Este arquivo já foi importado nesta loja.",{exact:true}).waitFor();assert.equal(data.products.length,before+1);
 await select({name:"catalogo.csv",mimeType:"text/csv",buffer:Buffer.from("nome;preco;estoque\nCSV QA;24,50;2")});await button(page,"Importar catálogo").click();await page.getByText("1 produtos importados. Total deste arquivo: 1.",{exact:true}).waitFor();
 await ready(page,"produtos");await page.getByRole("table",{name:"Lista de produtos"}).getByText("CSV QA",{exact:true}).waitFor();assert.equal(data.products.find(x=>x.name==="CSV QA").price_cents,2450);assert.equal(s.staged.size,0);assert.ok(s.cancelled.length>=2);await capture("importacao-persistida");
 return {invalidFile:true,zipPhotoPromotion:true,ambiguousCommitRetry:true,digestDeduplication:true,cleanupRequested:true,csv:true,reload:true};
}
async function purchases(page,data,calls,ready,capture){
 const s=state(data);await button(page,"Fornecedores").click();await button(page,"Novo fornecedor").click();await page.getByRole("heading",{name:"Novo fornecedor",exact:true}).waitFor();
 await page.getByLabel("Nome",{exact:true}).fill("Fornecedor QA");await page.getByLabel("Telefone",{exact:true}).fill("62999999999");await button(page,"Salvar fornecedor").click();await page.getByText("Fornecedor salvo.",{exact:true}).waitFor();
 await ready(page,"compras");await button(page,"Fornecedores").click();await page.getByText("Fornecedor QA",{exact:true}).waitFor();await button(page,"Editar").click();await page.getByLabel("Nome",{exact:true}).fill("Fornecedor QA revisado");await button(page,"Salvar fornecedor").click();await page.getByText("Fornecedor QA revisado",{exact:true}).waitFor();
 await ready(page,"compras");await button(page,"Nova compra").click();await page.getByRole("heading",{name:"Dados da compra"}).waitFor();
 const purchaseForm=page.locator("form").filter({has:page.getByRole("heading",{name:"Dados da compra",exact:true})});const supplierSelect=purchaseForm.locator("label").filter({hasText:/^Fornecedor/}).locator("select");await supplierSelect.selectOption(s.suppliers[0].id);assert.equal(await supplierSelect.inputValue(),s.suppliers[0].id);await page.getByLabel("Nota ou referência").fill("NF-QA-01");const variantSelect=purchaseForm.locator("label").filter({hasText:/^Produto e variação/}).locator("select");await variantSelect.selectOption("variant-1");assert.equal(await variantSelect.inputValue(),"variant-1");await page.getByLabel("Quantidade",{exact:true}).fill("2");await page.getByLabel("Custo unitário (R$)").fill("19.90");await button(page,"Salvar rascunho").click();await page.getByText("Compra salva como rascunho.",{exact:true}).waitFor();
 const row=s.purchases[0],stock=data.products[0].variants[0].stock;assert.equal(row.total_cents,3980);assert.equal(row.status,"draft");
 await ready(page,"compras");await page.getByText(/NF-QA-01.*Rascunho/).waitFor();await button(page,"Editar").click();await page.getByLabel("Quantidade",{exact:true}).fill("3");await button(page,"Salvar rascunho").click();await page.getByText("Compra salva como rascunho.",{exact:true}).waitFor();assert.equal(row.total_cents,5970);
 page.once("dialog",d=>d.accept());await button(page,"Receber").click();await page.getByText("Recebimento registrado.",{exact:true}).waitFor();
 assert.equal(row.status,"received");assert.equal(data.products[0].variants[0].stock,stock+3);assert.equal(data.catalog_expenses.filter(e=>e.description==="Compra NF-QA-01").length,1);
 await ready(page,"compras");await page.getByText(/NF-QA-01.*Recebida/).waitFor();assert.equal(await button(page,"Receber").count(),0);await capture("compra-recebida");
 return {supplierCreate:true,supplierEdit:true,purchaseDraft:true,draftEdit:true,receive:true,stockAndExpenseContract:true,reload:true};
}
async function finance(page,data,calls,ready,capture,section){
 const s=state(data),table=page.getByRole("table",{name:"Despesas do catálogo"}),row=name=>table.getByRole("row").filter({hasText:name});
 await button(page,"Nova despesa").click();let dialog=page.getByRole("dialog",{name:"Nova despesa"});await dialog.getByLabel("Descrição").fill("Despesa QA");await dialog.getByLabel("Valor (R$)").fill("31.25");
 s.failExpense=true;await button(dialog,"Salvar despesa").click();await dialog.getByRole("alert").waitFor();assert.equal(data.catalog_expenses.some(x=>x.description==="Despesa QA"),false);
 await button(dialog,"Salvar despesa").click();await dialog.waitFor({state:"hidden"});await row("Despesa QA").waitFor();
 await ready(page,section);await row("Despesa QA").waitFor();await button(row("Despesa QA"),"Editar").click();dialog=page.getByRole("dialog",{name:"Editar despesa"});await dialog.getByLabel("Descrição").fill("Despesa QA revisada");await dialog.getByLabel("Valor (R$)").fill("32.50");await button(dialog,"Salvar despesa").click();await dialog.waitFor({state:"hidden"});await row("Despesa QA revisada").waitFor();
 const expense=data.catalog_expenses.find(e=>e.description==="Despesa QA revisada");assert.equal(expense.amount_cents,3250);
 await button(page,"Contas a pagar").click();await button(row("Despesa QA revisada"),"Marcar como paga").click();dialog=page.getByRole("dialog",{name:"Confirmar pagamento"});await button(dialog,"Confirmar pagamento").click();await dialog.waitFor({state:"hidden"});await row("Despesa QA revisada").waitFor({state:"hidden"});assert.ok(expense.paid_date);
 await ready(page,section);await button(page,"Contas pagas").click();await row("Despesa QA revisada").waitFor();await button(row("Despesa QA revisada"),"Reabrir").click();dialog=page.getByRole("dialog",{name:"Reabrir conta"});await button(dialog,"Reabrir conta").click();await dialog.waitFor({state:"hidden"});assert.equal(expense.paid_date,null);
 await ready(page,section);await button(page,"Contas a pagar").click();await row("Despesa QA revisada").waitFor();await capture("despesa-reaberta");
 return {create:true,serverError:true,edit:true,pay:true,reopen:true,reload:true};
}
module.exports={imported,purchases,finance};
