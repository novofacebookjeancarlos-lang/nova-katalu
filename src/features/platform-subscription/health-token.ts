import { timingSafeEqual } from "node:crypto";

/** A verificação profunda nunca deve estar acessível anonimamente. */
export function validHealthToken(provided: string | null, expected: string | undefined): boolean {
  if (!provided || !expected || expected.length < 24) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
