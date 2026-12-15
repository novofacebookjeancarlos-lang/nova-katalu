import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("Vitrine V2 uses the same configurable header for home, product and merchant preview", () => {
  const home = source("src/features/storefront/layouts/vitrine2/home.tsx");
  const top = source("src/features/storefront/layouts/vitrine2/header-bars.tsx");
  const editor = source("src/components/merchant/vitrine2-sections-editor.tsx");
  const schema = source("src/features/storefront/config/schema.ts");
  const types = source("src/features/storefront/config/layout-settings.ts");
  for (const key of [
    "v2TopMessage", "v2TopBackground", "v2HeaderBackground",
    "v2HeaderAccent", "v2DispatchMessage", "v2ShowPickup",
    "v2ShowPayment", "v2ShowReturns",
  ]) {
    assert.ok(editor.includes(key), "layout editor misses " + key);
    assert.ok(schema.includes(key), "storefront validator misses " + key);
    assert.ok(types.includes(key), "layout settings type misses " + key);
  }
  assert.equal((home.match(/<Vitrine2TopBars catalog=\{catalog\} checkoutStatus=\{checkoutStatus\}\/>/g) || []).length, 2,
    "home and product must share the same verified checkout status");
  assert.match(home, /v2HeaderPalette\(catalog\)/);
  assert.match(top, /checkoutStatus\.pickup === true/,
    "pickup notice must come from verified checkout availability, not unverified theme settings");
  assert.match(top, /checkoutStatus\?\.enabled === true/);
  assert.match(top, /checkoutStatus\.deliveryReady === true/);
  assert.match(top, /catalog\.sales_mode === "storefront"/);
  assert.match(top, /catalog\.theme\.settings\?\.footer\?\.returns/);
  assert.doesNotMatch(top, /5% OFF|Frete Grátis|Sem juros|PROMO12|PRIMEIRA5/,
    "editorial header may not advertise financial incentives without checkout validation");
});

test("Storefront opens in another browser tab from preview, navigation and overview", () => {
  for (const path of [
    "src/components/merchant/store-preview.tsx",
    "src/components/merchant/navigation.tsx",
    "src/components/merchant/overview.tsx",
  ]) {
    const file = source(path);
    assert.match(file, /target="_blank" rel="noopener noreferrer"/, path);
  }
});

test("Product discount badge shows real savings, not an unverified coupon", () => {
  const detail = source("src/features/storefront/layouts/vitrine2/detail.tsx");
  const style = source("src/features/storefront/layouts/vitrine2/detail.css");
  assert.match(detail,/detailPriceFacts\(product,variant,settings,catalog\.sales_mode==="storefront"\)/);
 assert.match(source("src/features/storefront/shared/display-price.ts"),/settings\?\.showPromotion!==false/);
  assert.match(source("src/features/storefront/shared/display-price.ts"),/regularPrice>amount/);
  assert.match(detail, /\{discount\}% OFF/);
  assert.match(detail, /money\(savings\)/);
  assert.match(style, /\.v2-product-offer-strip/);
  assert.match(style, /background: #edfdf5/);
  assert.doesNotMatch(detail, /promo_code|PRIMEIRA5|frete gratis/i);
});
