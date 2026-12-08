/** Immutable commercial table v1. Never edit a published version in place. All BRL amounts are cents. */
export const pricingConfig = {
  version: "personalized-2026-12-03-v1",
  endingCents: 90,
  catalogo: {
    base: 1490, ceiling: 2490,
    products: [
      { limit: 50, cents: 0 }, { limit: 150, cents: 100 },
      { limit: 500, cents: 200 }, { limit: 1000, cents: 350 },
      { limit: 2000, cents: 500 }, { limit: 5000, cents: 650 },
      { limit: 10000, cents: 800 },
    ],
    photos: [
      { limit: 5, cents: 0 }, { limit: 10, cents: 50 },
      { limit: 20, cents: 100 }, { limit: 30, cents: 200 },
    ],
  },
  loja: {
    base: 1990, ceiling: 3490,
    products: [
      { limit: 50, cents: 0 }, { limit: 150, cents: 150 },
      { limit: 500, cents: 300 }, { limit: 1000, cents: 500 },
      { limit: 2000, cents: 750 }, { limit: 5000, cents: 1000 },
      { limit: 10000, cents: 1200 },
    ],
    photos: [
      { limit: 5, cents: 0 }, { limit: 10, cents: 100 },
      { limit: 20, cents: 200 }, { limit: 30, cents: 300 },
    ],
  },
  video: {
    maxDurationSeconds: 10,
    hosting: [
      { limit: 10, cents: 490 }, { limit: 30, cents: 990 },
      { limit: 100, cents: 1990 },
    ],
    views: [
      { limit: 3000, cents: 990 }, { limit: 10000, cents: 2490 },
      { limit: 30000, cents: 5990 },
    ],
    // Reference inputs for margin estimates only; not customer billing.
    streamCosts: {
      brlPerUsd: 6, storageUsdPerThousandMinutes: 5,
      deliveryUsdPerThousandMinutes: 1, segmentSeconds: 4,
    },
  },
  annual: { enabled: false, freeMonths: 2 },
  graceDays: 5,
  usageWarningPercent: 80,
} as const;
