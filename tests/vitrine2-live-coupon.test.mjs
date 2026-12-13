import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normalizePublicOffer } from "../src/features/storefront-checkout/offer-contract.ts";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");

test("public promotion contract fails closed without complete and valid coupon data", () => {
  const valid = {code:"PRIMEIRA5",kind:"percent",value:5,minimumCents:10000,firstPurchaseOnly:true};
  assert.deepEqual(normalizePublicOffer(valid),valid);
  assert.equal(normalizePublicOffer(null),null);
  for (const broken of [
    {...valid,code:"abc<script>"}, {...valid,code:""}, {...valid,kind:"other"},
    {...valid,value:101}, {...valid,value:0}, {...valid,value:1.4},
    {...valid,minimumCents:-100}, {...valid,firstPurchaseOnly:"sim"},
  ]) assert.equal(normalizePublicOffer(broken),null);
  assert.deepEqual(normalizePublicOffer({code:"DESCONTO10",kind:"fixed",value:1000,minimumCents:0,firstPurchaseOnly:false}),
    {code:"DESCONTO10",kind:"fixed",value:1000,minimumCents:0,firstPurchaseOnly:false});
});

test("public offer endpoint only exposes a currently active published tenant coupon", () => {
  const route = read("src/routes/api.storefront.offer.ts");
  const server = read("src/features/storefront-checkout/offer.server.ts");
  assert.match(route,/handlePublicStoreOffer\(request\)/);
  assert.match(server,/store\.sales_mode !== "storefront"/);
  assert.match(server,/store\.suspended_at/);
  assert.match(server,/theme\.layoutId !== "vitrine2"/);
  assert.match(server,/theme\.settingsByLayout\?\.vitrine2\?\.v2FeaturedCoupon/);
  assert.match(server,/\.eq\("store_id", store\.id\)\.eq\("code", code\)/);
  assert.match(server,/coupon\.active/);
  assert.match(server,/coupon\.ends_at/);
  assert.match(server,/campaign\.active/);
  assert.match(server,/count >= coupon\.max_uses/);
  assert.match(server,/\.eq\("store_id", store\.id\)\.eq\("merchant_coupon_id", coupon\.id\)/);
  assert.match(server,/return noOffer\(\)/);
  assert.doesNotMatch(server,/subtotal\s*\*\s*coupon\.value\s*\/\s*100/);
});

test("merchant selects an existing coupon and published product pages share the verified banner", () => {
  const settings = read("src/features/storefront/config/layout-settings.ts");
  const schema = read("src/features/storefront/config/schema.ts");
  const editor = read("src/components/merchant/vitrine2-sections-editor.tsx");
  const top = read("src/features/storefront/layouts/vitrine2/header-bars.tsx");
  const form = read("src/features/storefront-checkout/checkout-form.tsx");
  assert.match(settings,/v2FeaturedCoupon\?: string/);
  assert.match(schema,/v2FeaturedCoupon: z\.union/);
  assert.match(editor,/db\.from\("merchant_coupons"\)/);
  assert.match(editor,/\.eq\("store_id",catalog\.id\)/);
  assert.match(editor,/v2FeaturedCoupon:event\.target\.value/);
  assert.match(top,/usePublicStoreOffer\(catalog\.slug/);
  assert.match(top,/verified\.firstPurchaseOnly/);
  assert.match(top,/verified\.code/);
  assert.match(form,/usePublicStoreOffer\(catalog\.slug/);
  assert.match(form,/setCoupon\(current => current\.trim\(\) \|\| offeredCoupon\.code\)/);
  assert.match(form,/body:JSON\.stringify\(\{slug:catalog\.slug,requestKey:key,destinationCep:cep,buyerEmail:email\.trim\(\)/);
  assert.doesNotMatch(top,/fetch\(.*merchant_coupons/);
  assert.doesNotMatch(form,/discountCents\s*=/);
});

test("verified V2 coupon is not hidden by an unconfigured payment or delivery integration", () => {
  const header = read("src/features/storefront/layouts/vitrine2/header-bars.tsx");
  const route = read("src/routes/loja.$slug.tsx");
  const custom = read("src/features/custom-domain/domain-dns.ts");
  assert.match(header,/usePublicStoreOffer\(catalog\.slug, catalog\.id !== "demo" &&\s+catalog\.sales_mode === "storefront" && Boolean\(config\?\.v2FeaturedCoupon\)\)/);
  assert.doesNotMatch(header,/checkoutStatus\.deliveryReady === true && Boolean\(config\?\.v2FeaturedCoupon\)/);
  assert.match(header,/verified\.code/);
  assert.match(route,/checkoutStatus\.enabled && checkoutStatus\.deliveryReady/);
  assert.match(custom,/path===\"\/api\/storefront\/offer\"/);
});
