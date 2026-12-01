/** Preços são definidos no servidor: nunca confiar em valor enviado pelo navegador. */
export function amountForSalesMode(mode: string | null | undefined, env: NodeJS.ProcessEnv = process.env): number {
  if (mode === "storefront") {
    if (env.STOREFRONT_CHECKOUT_ENABLED !== "true")
      throw new Error("O checkout da loja virtual ainda não está disponível para contratação.");
    const value = Number(env.STOREFRONT_MONTHLY_CENTS);
    if (!Number.isSafeInteger(value) || value < 100)
      throw new Error("Preço da loja virtual não configurado.");
    return value;
  }
  if (mode !== "catalog")
    throw new Error("Modalidade do catálogo inválida.");
  const value = Number(env.CATALOG_MONTHLY_CENTS ?? env.MONTHLY_CENTS ?? 2990);
  if (!Number.isSafeInteger(value) || value < 100)
    throw new Error("Preço de catálogo inválido.");
  return value;
}
