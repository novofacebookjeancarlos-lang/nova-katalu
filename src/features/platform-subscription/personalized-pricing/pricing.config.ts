/** Commercial table v3. Amounts are BRL cents; existing contracts retain their snapshots. */
import { pricingV2 } from "./pricing.v2.ts";
import { maxImageBytes } from "../../../lib/image-types.ts";
const photos=[...pricingV2.catalogo.photos,{limit:50,cents:1500},{limit:100,cents:2400}];
export const photoStorageCost={brlPerUsd:6,usdPerGbMonth:0.015,bytesPerGb:1_000_000_000,buffer:2,maxImageBytes} as const;
/** Expanded tiers reserve twice worst-case R2 storage cost, rounded up to a whole real.
 * Existing tiers are deliberately unchanged. Actual reads, writes, taxes and orphan uploads vary. */
export function expandedPhotoCents(products:number,tier:{limit:number;cents:number}):number{
 if(tier.limit<=30)return tier.cents;
 const {brlPerUsd,usdPerGbMonth,bytesPerGb,buffer,maxImageBytes}=photoStorageCost;
 const storage=products*tier.limit*maxImageBytes/bytesPerGb*usdPerGbMonth*brlPerUsd*buffer;
 return Math.max(tier.cents,Math.ceil(storage)*100);
}
const highest=expandedPhotoCents(10000,photos[photos.length-1]);
export const pricingConfig={
 ...pricingV2,version:"personalized-2026-12-03-v3",
 catalogo:{...pricingV2.catalogo,photos,ceiling:1490+1800+highest},
 loja:{...pricingV2.loja,photos,ceiling:1990+1800+highest},
} as const;
