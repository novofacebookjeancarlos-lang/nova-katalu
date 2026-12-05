import {test} from "node:test";
import assert from "node:assert/strict";
import {providerOperations,composeIntegrationStatus} from "../src/features/commerce/integration-status.ts";
import {commercialOperations} from "../src/features/commerce/operation-contract.ts";
const accepted={allowed:true,code:null,revision:"offer-r2",limits:{maxProducts:5,maxPhotosPerProduct:2}};
const denied={allowed:false,code:"COMMERCIAL_DENIED",revision:"offer-r3",limits:null};
test("same commercial namespace applies to every connector",()=>{
 assert.deepEqual(Object.keys(providerOperations).sort(),
  ["mercadopago","melhorenvio","bling","google_shopping","custom_domain","tiktok_shop","ai"].sort());
 for(const operation of Object.values(providerOperations))assert.ok(commercialOperations.includes(operation));
});
test("paid Google feature does not mean connected/approved external Google account",()=>{
 const paid=composeIntegrationStatus("google_shopping",accepted,"configured");
 assert.equal(paid.entitlement.allowed,true);
 assert.equal(paid.operational,"configured");
 assert.equal(paid.providerApproval,"unknown");
 assert.equal(paid.checkedAt,null);
 const unpaid=composeIntegrationStatus("google_shopping",denied,"configured");
 assert.equal(unpaid.connection,"configured");
 assert.equal(unpaid.operational,"commercial_blocked");
});
test("MP and Melhor Envio connection is never interpreted as provider verification",()=>{
 for(const provider of ["mercadopago","melhorenvio","bling"]){
  const state=composeIntegrationStatus(provider,accepted,"connected_unverified");
  assert.equal(state.operational,"needs_verification");
  assert.equal(state.providerApproval,"unknown");
 }
 const tiktok=composeIntegrationStatus("tiktok_shop",accepted,"not_homologated");
 assert.equal(tiktok.operational,"not_homologated");
 assert.equal(tiktok.connection,"not_homologated");
});

test("independent AI state and provider status failures cannot invent authentication",()=>{
 const ai=composeIntegrationStatus("ai",accepted,"configured");
 assert.equal(ai.configuration,"configured");
 assert.equal(ai.authentication,"not_applicable");
 assert.equal(ai.providerApproval,"not_applicable");
 assert.equal(ai.synchronization,"not_applicable");
 const google=composeIntegrationStatus("google_shopping",accepted,"unknown",{providerUnavailable:true});
 assert.equal(google.configuration,"unknown");
 assert.equal(google.failure,"provider_unavailable");
 assert.equal(google.providerApproval,"unknown");
});
test("expiration and Google sync failure remain independent of paid entitlement",()=>{
 const expired=composeIntegrationStatus("mercadopago",accepted,"needs_reauthorization");
 assert.equal(expired.reconnectRequired,true);
 assert.equal(expired.failure,"authorization_expired");
 assert.equal(expired.entitlement.allowed,true);
 const google=composeIntegrationStatus("google_shopping",accepted,"configured",{sync:"failed"});
 assert.equal(google.synchronization,"failed");
 assert.equal(google.providerApproval,"unknown");
});
