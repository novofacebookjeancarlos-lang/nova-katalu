export const brand = { name: "Use Link", logo: "/brand/use-link.webp", description: "Catálogo digital e loja virtual", currency: "BRL" } as const;
export const money = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: brand.currency }).format(cents / 100);
