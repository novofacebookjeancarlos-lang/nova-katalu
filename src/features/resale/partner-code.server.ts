import { createHash, timingSafeEqual } from "node:crypto";

/** Keep the partner code private; only its hash is compared in constant time. */
export function validPartnerCode(value: unknown, secret = process.env.KATALU_RESALE_REGISTRATION_CODE): boolean {
  if (!secret || secret.length < 10 || typeof value !== "string" || value.length > 256) return false;
  const hash = (input: string) => createHash("sha256").update(input).digest();
  return timingSafeEqual(hash(secret), hash(value));
}
