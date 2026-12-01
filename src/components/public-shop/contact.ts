export function whatsappContact(phone: string | undefined, message?: string) {
  const digits = phone?.replace(/\D/g, "");
  if (!digits || !/^\d{10,15}$/.test(digits)) return undefined;
  return `https://wa.me/${digits}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
}
