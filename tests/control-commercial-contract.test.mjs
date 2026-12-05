import assert from "node:assert/strict";
import {test} from "node:test";
import {parseControlCommercialCatalog,parseCommercialCatalog,controlOfferStatus} from "../src/features/commercial-ui/contracts.ts";
const base={code:"plan.catalog.base",name:"Catálogo",kind:"base",mode:"catalog",products:100,photosPerProduct:5,service:null,dependencies:[],maxQuantity:1,monthlyUnitCents:1490};
test("Control parses its privileged draft and published-offer projection, not the public catalogue",()=>{
 const draft={...base,status:"draft",privateStoreId:null,publishedOfferId:null,publishedVersion:null,salesEnabled:false,featureEnabled:false};
 const active={...draft,status:"available",publishedOfferId:"11111111-1111-4111-8111-111111111111",publishedVersion:"v1",salesEnabled:true,featureEnabled:true};
 const parsed=parseControlCommercialCatalog({offers:[draft,active]});
 assert.equal(parsed.length,2);
 assert.equal(controlOfferStatus(parsed[0]).label,"Rascunho");
 assert.equal(controlOfferStatus(parsed[1]).label,"Disponível");
 assert.throws(()=>parseCommercialCatalog({offers:[draft]}),/CATALOG_CONTRACT_INVALID/);
});
test("Public catalogue has a separate shape and cannot be confused with a Control definition",()=>{
 const publicOffer={...base,state:"available",offerId:"11111111-1111-4111-8111-111111111111",version:"v1",private:false};
 assert.equal(parseCommercialCatalog({offers:[publicOffer]}).length,1);
 assert.throws(()=>parseControlCommercialCatalog({offers:[publicOffer]}),/CONTROL_CATALOG_CONTRACT_INVALID/);
});
test("Control rejects partial data rather than silently inventing price or publication",()=>{
 assert.throws(()=>parseControlCommercialCatalog({offers:[{...base,status:"available",publishedOfferId:null}]}),/CONTROL_CATALOG_CONTRACT_INVALID/);
});

test('BRL input is converted to transport cents, never quote or prorata',async()=>{
 const {parseEnteredMonthlyPrice}=await import('../src/features/control/offer-input.ts');
 assert.equal(parseEnteredMonthlyPrice('14,90'),1490);
 assert.equal(parseEnteredMonthlyPrice('19,90'),1990);
 assert.equal(parseEnteredMonthlyPrice('0,00'),null);
 assert.equal(parseEnteredMonthlyPrice('-1,00'),null);
 assert.equal(parseEnteredMonthlyPrice('1,234'),null);
 assert.equal(parseEnteredMonthlyPrice('1000000000,00'),null);
});
