import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {normalizePublicCheckoutStatus,unavailableCheckoutStatus} from "../src/features/storefront-checkout/status-contract.ts";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("public checkout readiness fails closed if payment or fulfillment cannot work",()=>{
 const ready={enabled:true,deliveryReady:true,pickup:true,shipping:false,pixEnabled:true,cardPublicKey:"public-test-key"};
 assert.deepEqual(normalizePublicCheckoutStatus(ready),ready);
 for(const payload of [null,undefined,{},{"enabled":"true",deliveryReady:true,pickup:true,shipping:false},
   {...ready,shipping:undefined},{...ready,pickup:false,shipping:"false"}]){
   assert.deepEqual(normalizePublicCheckoutStatus(payload),unavailableCheckoutStatus);
 }
 assert.deepEqual(normalizePublicCheckoutStatus({...ready,enabled:false}),unavailableCheckoutStatus);
 assert.deepEqual(normalizePublicCheckoutStatus({...ready,deliveryReady:false}),{
   ...ready,deliveryReady:false,pixEnabled:false,cardPublicKey:null,
 });
 assert.deepEqual(normalizePublicCheckoutStatus({...ready,pickup:false,shipping:false}),{
   ...ready,deliveryReady:false,pickup:false,shipping:false,pixEnabled:false,cardPublicKey:null,
 });
 assert.equal(normalizePublicCheckoutStatus({...ready,pickup:false,shipping:true}).shipping,true);
});
test("status endpoint projects the existing canonical availability once, not another carrier or payment rule",()=>{
 const server=read("src/features/storefront-checkout/status.server.ts");
 assert.match(server,/checkoutAvailability\(db,store\)/);
 assert.match(server,/enabled,deliveryReady,pickup,shipping/);
 assert.match(server,/const canPay=enabled&&deliveryReady/);
 assert.match(server,/const card=canPay\?await cardMerchant/);
 assert.doesNotMatch(server,/calculateShipping\(/);
 assert.doesNotMatch(server,/payments?\.create\(/);
});
test("one fetch controls real checkout and V2 trust claims, but not verified coupon visibility",()=>{
 const route=read("src/routes/loja.$slug.tsx");
 const storefront=read("src/features/storefront/storefront.tsx");
 const home=read("src/features/storefront/layouts/vitrine2/home.tsx");
 const header=read("src/features/storefront/layouts/vitrine2/header-bars.tsx");
 assert.equal((route.match(/fetch\("\/api\/storefront\/status/g)||[]).length,1);
 assert.match(route,/normalizePublicCheckoutStatus\(result\)/);
 assert.match(route,/checkoutStatus\.enabled && checkoutStatus\.deliveryReady/);
 assert.match(route,/checkoutStatus=\{onlineChecked\?checkoutStatus:undefined\}/);
 assert.match(route,/deliveryReady=\{checkoutStatus\.deliveryReady\}/);
 assert.match(storefront,/Storefront\(props: StorefrontProps\)/);
 assert.match(read("src/features/storefront/shared/contracts.ts"),/checkoutStatus\?: PublicCheckoutStatus/);
 assert.equal((home.match(/Vitrine2TopBars catalog=\{catalog\} checkoutStatus=\{checkoutStatus\}/g)||[]).length,2);
 assert.match(header,/checkoutStatus\?\.enabled === true &&/);
 assert.match(header,/catalog\.sales_mode === "storefront" && Boolean\(config\?\.v2FeaturedCoupon\)/);
 assert.doesNotMatch(header,/checkoutStatus\.deliveryReady === true && Boolean\(config\?\.v2FeaturedCoupon\)/);
 assert.match(header,/checkoutStatus\.shipping === true && checkoutStatus\.deliveryReady/);
 assert.match(header,/checkoutStatus\.deliveryReady === true && config\?\.v2ShowPayment !== false/);
 assert.match(header,/checkoutStatus\.pickup === true/);
 assert.doesNotMatch(header,/fetch\("\/api\/storefront\/status/);
});
