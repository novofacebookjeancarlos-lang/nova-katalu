const assert=require("node:assert/strict");
const {state}=require("./fixtures/merchant-remaining-write-fixture.cjs");
const button=(p,name)=>p.getByRole("button",{name,exact:true});
const count=(calls,key)=>calls.filter(c=>c.key===key).length;
async function settings(page,data,calls,ready,capture){
 const s=state(data);await page.getByRole("tab",{name:"Dados e contatos"}).click();const panel=page.getByRole("tabpanel",{name:"Dados e contatos"});await panel.getByLabel("Endereço comercial",{exact:true}).fill("Rua QA, 10");await panel.getByLabel("Política de privacidade",{exact:true}).fill("Política fictícia de teste.");
 s.failTheme=true;const before=count(calls,"publish_store_if_revision");await button(panel,"Salvar configurações").click();await button(panel,"Tentar novamente").waitFor();assert.equal(count(calls,"publish_store_if_revision"),before);assert.equal(await panel.getByLabel("Endereço comercial",{exact:true}).inputValue(),"Rua QA, 10");
 await button(panel,"Tentar novamente").click();await page.locator(".pt-merchant-feedback[role=status]").filter({hasText:"Vitrine publicada e confirmada."}).waitFor();assert.equal(data.store.published.settings.footer.address,"Rua QA, 10");assert.equal(data.store.published.settings.footer.privacy,"Política fictícia de teste.");
 await ready(page,"configuracao");await page.getByRole("tab",{name:"Dados e contatos"}).click();assert.equal(await panel.getByLabel("Endereço comercial",{exact:true}).inputValue(),"Rua QA, 10");await capture("dados-persistidos");
 return {conflict:true,noPublishOnFailure:true,confirmedPublish:true,reload:true};
}
async function sales(page,data,calls,ready,capture,section){
 const mode=section==="catalogo-config";const toggle=page.getByRole("switch",{name:/^Pix/});const checked=await toggle.isChecked();await toggle.setChecked(!checked);
 if(mode){const fee=page.getByRole("switch",{name:/Cobrar taxa de entrega/});await fee.check();await page.getByLabel("Valor da taxa (R$)").fill("12.50");}
 await button(page,"Salvar configurações").click();await page.locator(".pt-merchant-feedback[role=status]").filter({hasText:"Vitrine publicada e confirmada."}).waitFor();assert.equal(data.store.published.settings.footer.payments.includes("pix"),!checked);if(mode)assert.equal(data.store.published.settings.footer.deliveryFeeCents,1250);
 await ready(page,section);assert.equal(await toggle.isChecked(),!checked);if(mode)assert.equal(await page.getByLabel("Valor da taxa (R$)").inputValue(),"12.5");await capture("pagamento-persistido");return {paymentDisplay:true,manualFee:mode,confirmedPublish:true,reload:true};
}
async function shipping(page,data,calls,ready,capture){
 data.store.checkout_delivery_mode="payment_and_shipping";await ready(page,"loja-frete");
 const group=page.getByRole("group",{name:"Modo do checkout"});await group.getByRole("radio",{name:/^Só pagamento/}).check();await button(page,"Salvar modo do checkout").click();await page.getByText("Modo do checkout salvo.",{exact:true}).waitFor();assert.equal(data.store.checkout_delivery_mode,"payment_only");
 const origin=page.getByLabel("CEP de onde os pedidos serão enviados");await origin.fill("74000000");const pickup=page.getByRole("switch",{name:"Permitir retirada diretamente na loja"});await pickup.check();
 const before=count(calls,"publish_store_if_revision");await button(page,"Salvar opções de entrega").click();await page.getByText("Entrega e retirada salvas e ativadas na loja.",{exact:true}).waitFor();assert.equal(count(calls,"publish_store_if_revision"),before);assert.equal(data.store.draft.settings.originPostalCode,"74000000");assert.equal(data.store.draft.settings.allowPickup,true);
 await ready(page,"loja-frete");await origin.waitFor();assert.equal(await origin.inputValue(),"74000000");assert.equal(await pickup.isChecked(),true);assert.equal(await group.getByRole("radio",{name:/^Só pagamento/}).isChecked(),true);await capture("frete-persistido");return {checkoutMode:true,shippingCAS:true,noFullPublish:true,reload:true};
}
async function integrations(page,data,calls,ready,capture){
 const s=state(data);s.connections=[{provider:"mercadopago",connected_at:"2026-12-16T10:00:00Z",expires_at:"2099-01-01T00:00:00Z"}];await ready(page,"loja-integracoes");
 const card=page.locator(".ui-card").filter({has:page.getByRole("heading",{name:"Mercado Pago",exact:true})});await card.getByText("Conta conectada",{exact:true}).waitFor();await button(card,"Testar conexão").click();await card.getByText(/Acesso verificado/).waitFor();
 await button(card,"Desconectar").click();const dialog=page.getByRole("dialog",{name:"Desconectar integração"});await button(dialog,"Desconectar serviço").click();await dialog.waitFor({state:"hidden"});assert.equal(s.connections.length,0);
 await ready(page,"loja-integracoes");await card.getByText("Não conectada",{exact:true}).waitFor();assert.equal(count(calls,"/api/integrations/disconnect"),1);await capture("integracao-desconectada");
 return {verifiedRead:true,disconnect:true,reload:true,liveProvider:false};
}
async function domain(page,data,calls,ready,capture){
 const s=state(data);await page.getByRole("heading",{name:"1. Informe seu domínio",exact:true}).waitFor();await page.getByLabel("Domínio",{exact:true}).fill("https://invalido");await button(page,"Conectar domínio").click();assert.equal(count(calls,"domain"),0);
 await page.getByLabel("Domínio",{exact:true}).fill("lojista-qa.com.br");await button(page,"Conectar domínio").click();await page.getByText("Endereço registrado. Configure o CNAME abaixo.",{exact:true}).waitFor();assert.equal(s.domain.hostname,"www.lojista-qa.com.br");
 await ready(page,"dominio");await page.getByRole("heading",{name:"3. Verifique a conexão",exact:true}).waitFor();await button(page,"Verificar DNS e HTTPS").click();await page.getByText("DNS e HTTPS confirmados.",{exact:true}).waitFor();assert.equal(s.domain.sslStatus,"active");
 await ready(page,"dominio");await page.getByText("HTTPS: confirmado",{exact:true}).waitFor();await button(page,"Desconectar domínio").click();await button(page,"Confirmar desconexão").click();await page.getByText("Domínio desconectado. Seu endereço da Katáluu foi preservado.",{exact:true}).waitFor();assert.equal(s.domain.detached,true);
 await ready(page,"dominio");await button(page,"Reconectar e verificar").waitFor();await capture("dominio-desconectado");return {invalidDomain:true,reserve:true,verify:true,detach:true,reload:true,liveProvider:false};
}
async function account(page,data,calls,ready,capture,origin,owner){
 const input=page.getByRole("textbox",{name:"Novo endereço de e-mail",exact:true});await input.fill(owner.email);await button(page,"Solicitar alteração").click();await page.getByText("Informe um endereço diferente do e-mail atual.",{exact:true}).waitFor();assert.equal(state(data).accountEmail,null);
 await input.fill("alteracao-qa@example.test");await button(page,"Solicitar alteração").click();await page.getByText("Enviamos instruções para confirmar a alteração. Confira seus e-mails.",{exact:true}).waitFor();assert.equal(state(data).accountEmail,"alteracao-qa@example.test");
 await page.goto(origin+"/conta");await page.getByText(owner.email,{exact:true}).waitFor();await capture("email-confirmacao-pendente");return {sameEmailRejected:true,changeRequested:true,currentEmailUnchanged:true,reload:true,liveEmail:false};
}
module.exports={settings,sales,shipping,integrations,domain,account};
