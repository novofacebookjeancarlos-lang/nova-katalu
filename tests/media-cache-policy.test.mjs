import { test } from "node:test";
import assert from "node:assert/strict";
import { mediaResponseHeaders } from "../src/features/security-foundation/media-cache-policy.ts";
test("media response never permits shared cache, including errors and uploads", () => {
  for (const contentType of [undefined, "image/png", "image/webp"]) {
    const headers = new Headers(mediaResponseHeaders(contentType));
    assert.equal(headers.get("cache-control"), "private, no-store");
    assert.equal(headers.get("x-content-type-options"), "nosniff");
    assert.equal(headers.get("content-type"), contentType ?? null);
  }
});
