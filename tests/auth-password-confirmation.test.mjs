import { test } from "node:test";
import assert from "node:assert/strict";
import { passwordsMatch } from "../src/features/auth/password-validation.ts";

test("signup and recovery require an exact repeated password", () => {
  assert.equal(passwordsMatch("a-strong-password", "a-strong-password"), true);
  assert.equal(passwordsMatch("a-strong-password", "a-strong-passwrod"), false);
  assert.equal(passwordsMatch("a-strong-password", null), false);
  assert.equal(passwordsMatch("a-strong-password ", "a-strong-password"), false);
  assert.equal(passwordsMatch("a-strong-password", new File(["x"], "password.txt")), false);
});
