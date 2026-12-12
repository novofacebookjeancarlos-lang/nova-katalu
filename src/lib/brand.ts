export const brand = {
  name: "Katálu",
  logo: "/brand/katalu-horizontal.webp",
  logoOnDark: "/brand/katalu-horizontal-white.webp",
  website: "https://kataluu.com.br/",
  sharingImage: "https://kataluu.com.br/brand/katalu-social.webp",
  appIcon: "/brand/katalu-app.webp",
  description: "Catálogo digital e loja virtual",
  currency: "BRL",
} as const;

export const money = (cents: number) => new Intl.NumberFormat("pt-BR", {
  style: "currency", currency: brand.currency,
}).format(cents / 100);
