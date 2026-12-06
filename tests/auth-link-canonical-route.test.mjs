import test from "node:test";
import assert from "node:assert/strict";
import { canonicalPageUrl, cleanAuthLinkPath, internalPageUrl } from "../src/lib/host-routing.ts";

const domain = "kataluu.com.br";
const origin = "https://app." + domain;

for (const area of ["confirmar-email", "recuperar-senha"]) {
  test("auth link retains canonical " + area + " after sanitizing history", () => {
    const direct = new URL("/" + area, origin);
    direct.hash = "token_hash=" + "x".repeat(32);
    const canonical = canonicalPageUrl(direct, domain, true);
    assert.ok(canonical);
    assert.equal(canonical.pathname, "/");
    assert.equal(canonical.searchParams.get("area"), area);
    canonical.searchParams.set("token_hash", "synthetic");
    canonical.searchParams.set("redirect_to", "https://example.invalid/");
    const cleaned = new URL(cleanAuthLinkPath(canonical), origin);
    assert.equal(cleaned.href, origin + "/?area=" + area);
    assert.equal(cleaned.hash, "");
    assert.equal(internalPageUrl(cleaned, domain)?.pathname, "/" + area);
    assert.equal(cleanAuthLinkPath(cleaned), cleanAuthLinkPath(canonical));
    assert.equal(cleanAuthLinkPath(direct), "/" + area);
  });
}
test("auth cleanup retains only a recognized auth area on root", () => {
  assert.equal(cleanAuthLinkPath(new URL("/?area=checkout&token_hash=synthetic#fragment", origin)), "/");
  assert.equal(cleanAuthLinkPath(new URL("/?area=confirmar-email&area=checkout#fragment", origin)), "/?area=confirmar-email");
  assert.equal(cleanAuthLinkPath(new URL("/recuperar-senha?area=confirmar-email#fragment", origin)), "/recuperar-senha");
});
