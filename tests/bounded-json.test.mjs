import assert from "node:assert/strict";
import { test } from "node:test";
import { readBoundedJson, RequestBodyTooLarge } from "../src/lib/bounded-json.server.ts";

test("request JSON accepts the byte limit and rejects larger bodies", async () => {
  const body = JSON.stringify({ name: "Katáluu" });
  const bytes = new TextEncoder().encode(body);
  const request = () => new Request("https://example.test", { method: "POST", body: bytes });
  assert.deepEqual(await readBoundedJson(request(), bytes.length), { name: "Katáluu" });
  await assert.rejects(readBoundedJson(request(), bytes.length - 1), RequestBodyTooLarge);
  await assert.rejects(readBoundedJson(new Request("https://example.test"), 20), SyntaxError);
});
