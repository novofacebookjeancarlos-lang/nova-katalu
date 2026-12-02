/** Apenas a conta explicitamente autorizada no ambiente pode iniciar o Control. */
export function bootstrapOwnerMatches(configured: string | undefined, email: string | undefined, confirmed: boolean): boolean {
  if (!confirmed || !configured || !email) return false;
  const target = configured.trim().toLowerCase();
  if (target.length < 6 || target.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) return false;
  return target === email.trim().toLowerCase();
}
