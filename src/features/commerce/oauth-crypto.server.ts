import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export type CommerceProvider = "mercadopago" | "melhorenvio";
export type CredentialProvider = CommerceProvider | "bling" | "mercado_livre" | "shopee" | "tiktok_shop";
export const commerceProviders: CommerceProvider[] = ["mercadopago", "melhorenvio"];

export const randomState = () => randomBytes(32).toString("base64url");
export const stateDigest = (value: string) => createHash("sha256").update(value).digest("hex");
export const challenge = (verifier: string) =>
  createHash("sha256").update(verifier).digest("base64url");

function key(): Buffer {
  const secret = process.env.INTEGRATIONS_ENCRYPTION_KEY ?? "";
  const result = Buffer.from(secret, "base64");
  if (result.length !== 32) throw new Error("Chave de integração inválida.");
  return result;
}

/** AES-256-GCM com escopo da loja/provedor como authenticated additional data. */
export function seal(secret: string, storeId: string, provider: CredentialProvider): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(`${storeId}:${provider}`));
  const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map(part => part.toString("base64url")).join(".");
}

export function unseal(payload: string, storeId: string, provider: CredentialProvider): string {
  const parts = payload.split(".");
  if (parts.length !== 3) throw new Error("Credencial inválida.");
  const [iv, tag, value] = parts.map(part => Buffer.from(part, "base64url"));
  if (iv.length !== 12 || tag.length !== 16) throw new Error("Credencial inválida.");
  const cipher = createDecipheriv("aes-256-gcm", key(), iv, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(`${storeId}:${provider}`));
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(value), cipher.final()]).toString("utf8");
}

/** Web Crypto uses the same stored AES-GCM envelope, with the tag after the ciphertext. */
export async function unsealBling(payload: string, storeId: string): Promise<string> {
  const parts = payload.split(".");
  if (parts.length !== 3) throw new Error("Credencial inválida.");
  const [iv, tag, value] = parts.map(part => Buffer.from(part, "base64url"));
  if (iv.length !== 12 || tag.length !== 16) throw new Error("Credencial inválida.");
  const encryptionKey = await crypto.subtle.importKey("raw", Uint8Array.from(key()), "AES-GCM", false, ["decrypt"]);
  const decrypted = await crypto.subtle.decrypt({
    name: "AES-GCM",
    iv: Uint8Array.from(iv),
    additionalData: new TextEncoder().encode(`${storeId}:bling`),
    tagLength: 128,
  }, encryptionKey, Uint8Array.from(Buffer.concat([value, tag])));
  return new TextDecoder("utf-8", { fatal: true }).decode(decrypted);
}
