import test from "node:test";
import assert from "node:assert/strict";
import { createSessionKey, wrapKey, unwrapKey, encryptSession, decryptSession } from "../src/session-crypto/envelope.ts";
const scope = { instanceId: "00000000-0000-4000-8000-000000000001", recordKey: "creds" };
const other = { ...scope, instanceId: "00000000-0000-4000-8000-000000000002" };
test("envelope round trip and independent nonce", () => {
  const key = createSessionKey(), plain = Buffer.from("synthetic fixture");
  const one = encryptSession(key, scope, 1, plain), two = encryptSession(key, scope, 1, plain);
  assert.notEqual(one.nonce, two.nonce);
  assert.deepEqual(decryptSession(key, scope, one), plain);
  assert.notEqual(one.ciphertext, plain.toString("base64"));
});
test("cannot transplant across instance, record key or version", () => {
  const key = createSessionKey(), v = encryptSession(key, scope, 1, Buffer.from("fixture"));
  for (const target of [other, { ...scope, recordKey: "other" }]) {
    assert.throws(() => decryptSession(key, target, v), /WA_CRYPTO_AUTHENTICATION/);
  }
  assert.throws(() => decryptSession(key, scope, { ...v, version: 2 }), /WA_CRYPTO_AUTHENTICATION/);
});
test("tampered ciphertext and wrong key fail closed", () => {
  const key = createSessionKey(), v = encryptSession(key, scope, 1, Buffer.from("fixture"));
  assert.throws(() => decryptSession(key, scope, { ...v, ciphertext: Buffer.alloc(7).toString("base64") }), /WA_CRYPTO_AUTHENTICATION/);
  assert.throws(() => decryptSession(createSessionKey(), scope, v), /WA_CRYPTO_AUTHENTICATION/);
});
test("KEK rotation rewraps per-instance DEK without touching session records", () => {
  const oldKek = createSessionKey(), newKek = createSessionKey(), dek = createSessionKey();
  const wrapped = wrapKey(oldKek, scope.instanceId, 1, dek);
  assert.throws(() => unwrapKey(oldKek, other.instanceId, wrapped), /WA_CRYPTO_AUTHENTICATION/);
  const next = wrapKey(newKek, scope.instanceId, 2, unwrapKey(oldKek, scope.instanceId, wrapped));
  assert.deepEqual(unwrapKey(newKek, scope.instanceId, next), dek);
  assert.throws(() => unwrapKey(oldKek, scope.instanceId, next), /WA_CRYPTO_AUTHENTICATION/);
});
