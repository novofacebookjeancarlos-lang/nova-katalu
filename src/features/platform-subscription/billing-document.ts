export type BillingIdentity = { name: string; cpfCnpj: string; email: string };

export function normalizeDocument(document: string) {
  return document.replace(/\D/g, "");
}

export function validBillingIdentity(identity: BillingIdentity) {
  const digits = normalizeDocument(identity.cpfCnpj);
  return identity.name.trim().length >= 3 &&
    identity.name.trim().length <= 120 &&
    [11, 14].includes(digits.length) &&
    /^\S+@\S+\.\S+$/.test(identity.email);
}
