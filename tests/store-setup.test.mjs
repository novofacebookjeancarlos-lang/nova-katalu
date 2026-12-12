import {test} from "node:test";
import assert from "node:assert/strict";
import {normalizedWhatsapp,normalizeBasicTheme,validateSetupStep} from "../src/features/store-setup/basic-settings.ts";
const theme={name:"  Minha Loja  ",whatsapp:"(62) 99999-9999",layoutId:"classico",logo:"https://example.test/logo.webp",settings:{footer:{payments:["pix"],delivery:true,pickup:false,chargeDelivery:true,deliveryFeeCents:900}}};
test("configuração básica preserva aparência e normaliza contato brasileiro",()=>{
 const result=normalizeBasicTheme(theme);
 assert.equal(result.name,"Minha Loja");assert.equal(result.whatsapp,"5562999999999");assert.equal(result.logo,theme.logo);
 assert.deepEqual(result.settings,theme.settings);assert.equal(normalizedWhatsapp("+1 202 555 0199"),"12025550199");
});
test("catálogo exige WhatsApp, pagamento e recebimento válidos",()=>{
 assert.equal(validateSetupStep(theme,"catalog","identity"),undefined);
 assert.ok(validateSetupStep({...theme,whatsapp:""},"catalog","identity"));
 assert.ok(validateSetupStep({...theme,settings:{footer:{payments:[]}}},"catalog","payment"));
 assert.ok(validateSetupStep({...theme,settings:{footer:{delivery:false,pickup:false}}},"catalog","delivery"));
 assert.ok(validateSetupStep({...theme,settings:{footer:{chargeDelivery:true}}},"catalog","delivery"));
});
test("loja virtual permite deixar integrações para depois sem inventar configuração",()=>{
 assert.equal(validateSetupStep({...theme,whatsapp:""},"storefront","identity"),undefined);
 assert.ok(validateSetupStep({...theme,settings:{originPostalCode:"123"}},"storefront","delivery"));
 assert.equal(validateSetupStep({...theme,settings:{allowPickup:true}},"storefront","delivery"),undefined);
 assert.equal(validateSetupStep(theme,"storefront","payment"),undefined);
});
