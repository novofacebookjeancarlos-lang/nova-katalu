export type PixPayment = {
  id: string;
  amountCents: number;
  dueOn: string;
  encodedImage: string;
  payload: string;
  expirationDate: string;
};

export function pixExpiresAt(value: string) {
  // Asaas returns unzoned timestamps in Brasília time.
  const normalized = value.replace(" ", "T");
  return Date.parse(/(?:Z|[+-]\d\d:\d\d)$/i.test(normalized) ? normalized : normalized + "-03:00");
}
