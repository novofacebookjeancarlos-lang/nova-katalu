import { test } from "node:test";
import assert from "node:assert/strict";
import { checkoutStage } from "../src/features/commercial-ui/checkout-stage.ts";

const newMerchant = {allowed:false,panelAllowed:false,publicAllowed:false,reason:"not_contracted",source:"none",mode:null};
const pendingInitial = {operationId:"fixture-initial",kind:"initial",state:"pending",scheduledFor:null,validUntil:null};

test("first purchase has dedicated selection and review, not subscription administration", () => {
  assert.equal(checkoutStage(null,false,false),"choose");
  assert.equal(checkoutStage(newMerchant,false,false),"choose");
  assert.equal(checkoutStage(newMerchant,true,false),"review");
});
test("an accepted or resumable initial purchase stays in payment until canonical entitlement is granted", () => {
  assert.equal(checkoutStage(newMerchant,false,true),"payment");
  assert.equal(checkoutStage({...newMerchant,subscriptionId:"fixture",pendingOperations:[pendingInitial]},false,false),"payment");
  assert.equal(checkoutStage({...newMerchant,allowed:true},false,true),"account");
});
test("existing contracts and non-initial operations retain account management", () => {
  assert.equal(checkoutStage({...newMerchant,subscriptionId:"fixture"},true,false),"account");
  assert.equal(checkoutStage({...newMerchant,pendingOperations:[{...pendingInitial,kind:"pix_proportional"}]},false,false),"account");
});
