import { test } from "node:test";
import assert from "node:assert/strict";
import { mediaResponseHeaders, publicMediaResponseHeaders, publicMediaEdgeSeconds, publicMediaBrowserSeconds } from "../src/features/security-foundation/media-cache-policy.ts";
test("media response never permits shared cache, including errors and uploads", () => {
  for (const contentType of [undefined, "image/png", "image/webp"]) {
    const headers = new Headers(mediaResponseHeaders(contentType));
    assert.equal(headers.get("cache-control"), "private, no-store");
    assert.equal(headers.get("x-content-type-options"), "nosniff");
    assert.equal(headers.get("content-type"), contentType ?? null);
  }
});

test("only already-authorized public images are cacheable, with a short edge lifetime", () => {
  const browser = new Headers(publicMediaResponseHeaders("image/webp"));
  const edge = new Headers(publicMediaResponseHeaders("image/webp", "edge"));
  assert.match(browser.get("cache-control"), /^public, max-age=86400/);
  assert.equal(edge.get("cache-control"), "public, max-age=3600");
  assert.match(browser.get("cache-control"), /s-maxage=0, must-revalidate/);
  assert.ok(publicMediaEdgeSeconds <= 3600, "a suspension must reach the edge within one hour");
  assert.ok(publicMediaBrowserSeconds >= publicMediaEdgeSeconds);
  assert.equal(browser.get("x-content-type-options"), "nosniff");
  assert.equal(browser.get("content-type"), "image/webp");
});
