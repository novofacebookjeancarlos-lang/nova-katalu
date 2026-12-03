/** Immutable commercial table v2. Historical terms keep their original price-table version. */
import { pricingV1 } from "./pricing.v1.ts";
const products = [50,150,500,1000,2000,5000,10000].map((limit,index)=>({limit,cents:index*300}));
const photos = [5,10,20,30].map((limit,index)=>({limit,cents:index*300}));
export const pricingV2 = {
  ...pricingV1,
  version:"personalized-2026-12-03-v2",
  catalogo:{base:1490,ceiling:4190,products,photos},
  loja:{base:1990,ceiling:4690,products,photos},
} as const;
