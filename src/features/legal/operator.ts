function email(value: string | undefined) {
  const address = value?.trim();
  return address && /^[a-z\d.!#$%&'*+/=?^_`{|}~-]+@[a-z\d.-]+\.[a-z]{2,}$/i.test(address) ? address : undefined;
}

export const legalOperator = {
  name: import.meta.env?.VITE_KATALU_LEGAL_NAME?.trim() || "64.868.196 Jean Carlos de Oliveira Almeida (Katáluu)",
  document: import.meta.env?.VITE_KATALU_LEGAL_DOCUMENT?.trim() || "64.868.196/0001-13",
  address: import.meta.env?.VITE_KATALU_LEGAL_ADDRESS?.trim() || "Ed. Euro Working Concept, Rua 27, 116, Setor Oeste, Goiânia – GO, 74120-110",
  support: email(import.meta.env?.VITE_KATALU_SUPPORT_EMAIL) ?? "jean.prorepresentacoes@gmail.com",
  privacy: email(import.meta.env?.VITE_KATALU_PRIVACY_EMAIL) ?? "jean.prorepresentacoes@gmail.com",
};

export const commercialTermsVersion = "commercial-v1";
export const commercialTermsEnabled = import.meta.env?.VITE_KATALU_COMMERCIAL_TERMS === "true"
  && Object.values(legalOperator).every(Boolean);

export const cancellationLink = `mailto:${legalOperator.support}?subject=${encodeURIComponent("Cancelamento de assinatura — Katáluu")}`;
