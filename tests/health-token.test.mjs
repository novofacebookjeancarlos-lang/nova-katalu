import test from "node:test";
import assert from "node:assert/strict";
import { validHealthToken } from "../src/features/platform-subscription/health-token.ts";

test("healthcheck profundo somente com token completo", () => {
  const token = "segredo-robusto-do-job-de-conciliacao-12345";
  assert.equal(validHealthToken(token, token), true);
  assert.equal(validHealthToken(token + "x", token), false);
  assert.equal(validHealthToken(null, token), false);
  assert.equal(validHealthToken(token, undefined), false);
  assert.equal(validHealthToken("curto", "curto"), false);
});
