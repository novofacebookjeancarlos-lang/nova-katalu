import assert from "node:assert/strict";
import test from "node:test";
import { selectAdapter } from "../src/features/marketplace/adapter-availability.ts";
import { shopeeRegistration } from "../src/features/marketplace/adapters/shopee/index.ts";
import { tiktokShopRegistration } from "../src/features/marketplace/adapters/tiktok_shop/index.ts";

for (const registration of [shopeeRegistration, tiktokShopRegistration]) {
  const { adapter, enabledFlag, modeFlag } = registration;
  test(adapter.channel + ": flag ausente, ligada ou produção autorizada não ativa protocolo indisponível", () => {
    assert.equal(registration.status, "not_homologated");
    assert.equal(registration.sandboxReady, false);
    assert.equal(selectAdapter(registration, {}, "sandbox"), null);
    assert.equal(selectAdapter(registration, { [enabledFlag]: "true" }, "sandbox"), null);
    assert.equal(selectAdapter(registration, { [enabledFlag]: "true", [modeFlag]: "production" }, "production", true), null);
  });
  test(adapter.channel + ": chamada direta falha fechada sem autorização ou rede", async () => {
    assert.equal(await adapter.verifyWebhook(new Request("https://fixture.invalid")), null);
    await assert.rejects(adapter.fetchOrder("", {}, ""), { message: "UNSUPPORTED_OPERATION" });
    await assert.rejects(adapter.execute("", {}), { message: "UNSUPPORTED_OPERATION" });
  });
}
