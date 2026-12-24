import { test } from "node:test";
import assert from "node:assert/strict";
import { readableAccent } from "../src/lib/catalog.ts";
import { storefrontIds, getThemeId } from "../src/features/storefront/config/defaults.ts";
import { purchaseCapabilities } from "../src/features/storefront/config/capabilities.ts";
function luminosity(hex) {
  const full = hex.length === 4 ? "#" + [...hex.slice(1)].map(v => v + v).join("") : hex;
  return [1,3,5].map(i => parseInt(full.slice(i,i+2),16)/255)
    .map(x => x <= .04045 ? x/12.92 : ((x+.055)/1.055)**2.4)
    .reduce((n,x,i) => n + x * [.2126,.7152,.0722][i],0);
}
test("quatro layouts válidos (três existentes e um premium) e contraste mínimo das cores de lojista", () => {
  assert.deepEqual(storefrontIds, ["colecoes", "classico", "vitrine2", "premium-masculino", "premium-showroom", "premium-cosmeticos", "premium-perfumaria"]);
  for (let i=0;i<=0xffffff;i+=977) {
    const {bg,fg}=readableAccent("#"+i.toString(16).padStart(6,"0"));
    const levels=[luminosity(bg),luminosity(fg)].sort((a,b)=>b-a);
    assert.ok((levels[0]+.05)/(levels[1]+.05)>=4.5);
  }
});

test("temas já salvos abrem em um dos novos layouts", () => {
  assert.equal(getThemeId("anterior"), "classico");
  assert.deepEqual(storefrontIds.map(getThemeId), storefrontIds);
});

test("regras de compra e preço por modo", () => {
  for (const [purchaseMode, showBag, showWhatsappButton] of [
    ["whatsapp", false, true], ["bag", true, false], ["both", true, true], ["browse", false, false],
  ]) {
    const catalog = purchaseCapabilities("catalog", { purchaseMode, showPrice: false });
    assert.deepEqual([catalog.showBag, catalog.showWhatsappButton, catalog.showPrice], [showBag, showWhatsappButton, false]);
    const checkout = purchaseCapabilities("storefront", { purchaseMode, showPrice: false });
    assert.deepEqual([checkout.showBag, checkout.showWhatsappButton, checkout.showPrice], [true, false, true]);
  }
});
