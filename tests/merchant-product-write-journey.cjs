const assert=require("node:assert/strict");
const count=(calls,key)=>calls.filter(x=>x.key===key).length;
const list=page=>page.getByRole("table",{name:"Lista de produtos"});
const productRow=(page,name)=>list(page).getByRole("row").filter({has:page.getByText(name,{exact:true})});
const editorOf=page=>page.locator("[data-product-editor]");
const saveOf=editor=>editor.locator("[data-product-editor-actions] button[type=submit]");
async function section(editor,id){await editor.locator('[data-id="'+id+'"]').click();await editor.locator('[data-section="'+id+'"]:visible').waitFor();}
async function openAction(page,name,action){
 await page.getByRole("button",{name:"Ações de "+name,exact:true}).click();
 const menu=page.getByRole("group",{name:"Ações de "+name,exact:true});await menu.waitFor();await menu.getByRole("button",{name:action,exact:true}).click();
}
async function assertPersisted(page,ready,name){
 await ready(page,"produtos");await list(page).getByText(name,{exact:true}).waitFor();
}
async function createAndRetry(page,data,calls,shop,capture){
 const name="Produto QA persistente",editor=editorOf(page),save=saveOf(editor);
 await section(editor,"identity");await editor.locator('input[name="name"]').fill(name);
 await editor.locator('select[name="category"]').selectOption("category-1");await editor.locator('select[name="subcategory"]').selectOption("subcategory-1");
 await save.click();await editor.locator('[data-section="prices"]:visible').waitFor();
 assert.equal(count(calls,"save_catalog_product_with_subcategory"),0,"required price must block write");
 await editor.locator('input[name="price"]').fill("123.45");
 await editor.locator('input[name="promotion"]').fill("100.00");
 await section(editor,"stock");await editor.locator('input[name="stock"]').fill("4");
 // The draft belongs to session storage and is recovered after a real reload.
 await page.reload();await editor.locator('[data-section="stock"]:visible').waitFor();
 assert.equal(await editor.locator('input[name="stock"]').inputValue(),"4");
 await section(editor,"identity");assert.equal(await editor.locator('input[name="name"]').inputValue(),name);
 await section(editor,"prices");assert.equal(await editor.locator('input[name="price"]').inputValue(),"123.45");
 data.productWriteControl={deny:true};
 await save.click();await editor.getByRole("alert").filter({hasText:"Esta operação não está disponível"}).waitFor();
 assert.equal(count(calls,"save_catalog_product_with_subcategory"),0,"denied authority must block write");
 let release;
 data.productWriteControl={failNext:true,hold:new Promise(resolve=>{release=resolve;})};
 try{
  const request=page.waitForRequest(r=>r.url().endsWith("/rpc/save_catalog_product_with_subcategory")&&r.method()==="POST");
  await save.click();await request;
  await editor.getByRole("button",{name:"Salvando…",exact:true}).first().waitFor();
  assert.equal(await save.isDisabled(),true);
  assert.equal(await save.getAttribute("aria-busy"),"true");
  await editor.locator("form").evaluate(form=>{form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));});
  assert.equal(count(calls,"save_catalog_product_with_subcategory"),1,"duplicate submit");
  assert.ok(!data.products.some(p=>p.name===name),"unconfirmed write must not appear persisted");
  await capture("produto-salvando");
 }finally{release();data.productWriteControl.hold=undefined;}
 await editor.getByRole("alert").waitFor();
 assert.equal(await editor.locator('input[name="price"]').inputValue(),"123.45");
 assert.equal(await save.isDisabled(),false);
 await capture("produto-erro");
 await save.click();await list(page).getByText(name,{exact:true}).waitFor();
 const writes=calls.filter(x=>x.key==="save_catalog_product_with_subcategory");
 assert.equal(writes.length,2);assert.equal(writes[0].p.product,writes[1].p.product,"retry preserves product identity");
 assert.equal(writes[1].p.shop,shop);assert.equal(writes[1].p.category,"category-1");assert.equal(writes[1].p.subcategory,"subcategory-1");assert.equal(writes[1].p.product_price,12345);assert.equal(writes[1].p.promotional_price,10000);
 assert.equal(writes[1].p.options[0].stock,4);
 assert.equal(data.products.filter(p=>p.name===name).length,1);assert.equal(data.products.find(p=>p.name===name).subcategory_id,"subcategory-1");
 await capture("produto-criado");
 return writes[1].p.product;
}
async function editAndCopy(page,data,calls,id,ready,capture){
 const name="Produto QA persistente",edited="Produto QA revisado",copy=edited+" (cópia)";
 await assertPersisted(page,ready,name);
 await openAction(page,name,"Editar");
 const editor=editorOf(page);await page.getByRole("heading",{name:"Editar produto",exact:true}).waitFor();
 await section(editor,"identity");assert.equal(await editor.locator('input[name="name"]').inputValue(),name);
 await editor.locator('input[name="name"]').fill(edited);
 await section(editor,"stock");assert.equal(await editor.locator('input[name="stock"]').isDisabled(),true);
 await section(editor,"prices");await editor.locator('input[name="price"]').fill("139.90");
 await saveOf(editor).click();await list(page).getByText(edited,{exact:true}).waitFor();
 assert.equal(data.products.find(p=>p.id===id).price_cents,13990);
 assert.equal(data.products.find(p=>p.id===id).variants[0].stock,4);
 await assertPersisted(page,ready,edited);await openAction(page,edited,"Duplicar");
 await page.getByRole("heading",{name:"Duplicar produto",exact:true}).waitFor();
 assert.equal(await editor.locator('input[name="name"]').inputValue(),copy);
 await saveOf(editor).click();await list(page).getByText(copy,{exact:true}).waitFor();
 const duplicate=data.products.find(p=>p.name===copy);assert.ok(duplicate&&duplicate.id!==id);
 assert.ok(duplicate.variants[0].id!==data.products.find(p=>p.id===id).variants[0].id);
 await assertPersisted(page,ready,copy);await capture("produto-duplicado");
 return {edited,copy,copyId:duplicate.id};
}
async function bulkAndArchive(page,data,calls,ids,ready,capture){
 for(const name of [ids.edited,ids.copy])await page.getByRole("checkbox",{name:"Selecionar "+name,exact:true}).check();
 await page.getByRole("button",{name:"Editar em massa",exact:true}).click();
 let dialog=page.getByRole("dialog",{name:"Editar produtos em massa"});await dialog.waitFor();
 await dialog.getByLabel("O que deseja alterar?").selectOption("price_set");
 await dialog.getByLabel("Valor (R$)").fill("149.90");
 await dialog.getByRole("button",{name:"Aplicar alterações",exact:true}).click();await dialog.waitFor({state:"hidden"});
 const bulk=calls.filter(x=>x.key==="merchant_bulk_edit_products");assert.equal(bulk.length,1);
 assert.equal(bulk[0].p.product_ids.length,2);assert.ok(bulk[0].p.product_ids.includes(ids.copyId));
 await assertPersisted(page,ready,ids.copy);
 assert.equal(data.products.find(p=>p.name===ids.edited).price_cents,14990);
 assert.equal(data.products.find(p=>p.id===ids.copyId).price_cents,14990);
 assert.match(await productRow(page,ids.copy).textContent(),/149,90/);
 await capture("produto-lote");
 await openAction(page,ids.copy,"Arquivar");dialog=page.getByRole("dialog",{name:"Arquivar produto"});
 await dialog.getByRole("button",{name:"Arquivar produto",exact:true}).click();await dialog.waitFor({state:"hidden"});
 await list(page).getByText(ids.copy,{exact:true}).waitFor({state:"hidden"});
 await ready(page,"produtos");await list(page).waitFor();assert.equal(await list(page).getByText(ids.copy,{exact:true}).count(),0);
 await page.getByRole("button",{name:"Arquivados",exact:true}).click();
 await list(page).getByText(ids.copy,{exact:true}).waitFor();await capture("produto-arquivado");
 await openAction(page,ids.copy,"Restaurar");
 await list(page).getByText(ids.copy,{exact:true}).waitFor({state:"hidden"});
 await page.getByRole("button",{name:"Ocultos",exact:true}).click();
 await list(page).getByText(ids.copy,{exact:true}).waitFor();
 assert.equal(data.products.find(p=>p.id===ids.copyId).visible,false);
 assert.equal(data.products.find(p=>p.id===ids.copyId).archived_at,null);
 const archives=calls.filter(x=>x.key==="merchant_archive_product");assert.deepEqual(archives.map(x=>[x.p.item,x.p.archive]),[[ids.copyId,true],[ids.copyId,false]]);
 await assertPersisted(page,ready,ids.copy);
}
async function deleteCopy(page,data,calls,ids,ready,capture){
 await page.getByRole("checkbox",{name:"Selecionar "+ids.copy,exact:true}).check();
 await page.getByRole("button",{name:"Excluir em massa",exact:true}).click();
 const dialog=page.getByRole("dialog",{name:"Editar produtos em massa"});await dialog.waitFor();
 const button=dialog.getByRole("button",{name:"Excluir definitivamente",exact:true});
 assert.equal(await button.isDisabled(),true);
 await dialog.getByRole("checkbox",{name:/Confirmo a exclusão definitiva/}).check();
 await button.click();await dialog.waitFor({state:"hidden"});
 await list(page).getByText(ids.copy,{exact:true}).waitFor({state:"hidden"});
 await assertPersisted(page,ready,ids.edited);
 assert.equal(await list(page).getByText(ids.copy,{exact:true}).count(),0);
 assert.equal(data.products.some(p=>p.id===ids.copyId),false);
 assert.deepEqual(calls.filter(x=>x.key==="delete_products").map(x=>x.p.ids),[[ids.copyId]]);
 await capture("produto-excluido");
}
async function productWriteJourney(page,data,calls,shop,ready,capture){
 const id=await createAndRetry(page,data,calls,shop,capture);
 const ids=await editAndCopy(page,data,calls,id,ready,capture);
 await bulkAndArchive(page,data,calls,ids,ready,capture);
 await deleteCopy(page,data,calls,ids,ready,capture);
 return {create:true,denied:true,serverError:true,duplicateSubmit:true,draftReload:true,edit:true,duplicate:true,bulkPrice:true,archive:true,restore:true,delete:true,persistedAfterReload:true};
}
module.exports={productWriteJourney};
