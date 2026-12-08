import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type Envelope = Readonly<{ version: number; nonce: string; ciphertext: string; tag: string }>;
export type Scope = Readonly<{ instanceId: string; recordKey: string }>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function aad(scope: Scope, version: number, purpose: "session" | "dek"): Buffer {
  if (!uuid.test(scope.instanceId) || !scope.recordKey || scope.recordKey.length > 512 ||
      !Number.isSafeInteger(version) || version < 1) throw new Error("WA_CRYPTO_SCOPE");
  return Buffer.from(JSON.stringify(["kataluu-wa-v1", purpose, scope.instanceId, scope.recordKey, version]));
}
function assertKey(key: Buffer): void {
  if (key.length !== 32) throw new Error("WA_CRYPTO_KEY");
}
function seal(key: Buffer, scope: Scope, version: number, value: Buffer, purpose: "session" | "dek"): Envelope {
  assertKey(key);
  if (value.length > 2_097_152) throw new Error("WA_CRYPTO_SIZE");
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(aad(scope, version, purpose));
  const ciphertext = Buffer.concat([cipher.update(value), cipher.final()]);
  return { version, nonce: nonce.toString("base64"), ciphertext: ciphertext.toString("base64"),
    tag: cipher.getAuthTag().toString("base64") };
}
function open(key: Buffer, scope: Scope, value: Envelope, purpose: "session" | "dek"): Buffer {
  assertKey(key);
  try {
    if (value.ciphertext.length > 2_796_204) throw new Error("size");
    const nonce = Buffer.from(value.nonce, "base64");
    const tag = Buffer.from(value.tag, "base64");
    if (nonce.length !== 12 || tag.length !== 16) throw new Error("format");
    const decipher = createDecipheriv("aes-256-gcm", key, nonce);
    decipher.setAAD(aad(scope, value.version, purpose));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(Buffer.from(value.ciphertext, "base64")), decipher.final()]);
  } catch {
    throw new Error("WA_CRYPTO_AUTHENTICATION");
  }
}
export function createSessionKey(): Buffer { return randomBytes(32); }
export function wrapKey(kek: Buffer, instanceId: string, version: number, dek: Buffer): Envelope {
  assertKey(dek);
  return seal(kek, { instanceId, recordKey: "dek" }, version, dek, "dek");
}
export function unwrapKey(kek: Buffer, instanceId: string, value: Envelope): Buffer {
  const dek = open(kek, { instanceId, recordKey: "dek" }, value, "dek");
  assertKey(dek);
  return dek;
}
export function encryptSession(dek: Buffer, scope: Scope, version: number, value: Buffer): Envelope {
  return seal(dek, scope, version, value, "session");
}
export function decryptSession(dek: Buffer, scope: Scope, value: Envelope): Buffer {
  return open(dek, scope, value, "session");
}
