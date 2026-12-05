import {saoPauloDate} from "./access-status.ts";

/** Use real, half-open local calendar cycles, not a fixed 30-day approximation. */
export const ASAAS_MINIMUM_PIX_CENTS=500;
function day(value:string):number{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error("BILLING_CYCLE_INVALID");
 const ms=Date.parse(value+"T00:00:00.000Z");
 if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==value)throw Error("BILLING_CYCLE_INVALID");
 return ms/86400000;
}
export function prorateRecurringItem(input:{monthlyCents:number;cycleStart:string;cycleEndExclusive:string;now:Date;minimumCents?:number;trial?:boolean}){
 const {monthlyCents,cycleStart,cycleEndExclusive,now,trial=false,minimumCents=ASAAS_MINIMUM_PIX_CENTS}=input;
 if(!Number.isSafeInteger(monthlyCents)||monthlyCents<=0||monthlyCents>2147483647||
 !Number.isSafeInteger(minimumCents)||minimumCents<ASAAS_MINIMUM_PIX_CENTS)throw Error("BILLING_AMOUNT_INVALID");
 const today=saoPauloDate(now),start=day(cycleStart),end=day(cycleEndExclusive),current=day(today);
 if(end<=start||current<start||current>=end||end-start>31)throw Error("BILLING_CYCLE_INVALID");
 const totalDays=end-start,remainingDays=end-current;
 // Half-up rounding in integer centavos. No floating-point money.
 const numerator=BigInt(monthlyCents)*BigInt(remainingDays),denominator=BigInt(totalDays);
 const proportionalCents=Number((2n*numerator+denominator)/(2n*denominator));
 const mode=trial||proportionalCents<minimumCents?"next_renewal":"pix_proportional";
 return {mode,monthlyCents,proportionalCents,chargeCents:mode==="pix_proportional"?proportionalCents:0,
  effectiveOn:mode==="pix_proportional"?today:cycleEndExclusive,renewalOn:cycleEndExclusive,totalDays,remainingDays,
  requiresExplicitConfirmation:true,reason:trial?"trial_next_renewal":proportionalCents<minimumCents?"below_provider_minimum":"proportional"};
}
