/** Only sanitized, provider-read facts. Never stores raw provider payload or card data. */
export type RefundFact={id:string;amountCents:number;status:"approved"|"requested"|"rejected"|"reversed"};
export class RefundEvidenceError extends Error {}
export function verifiedRefundFacts(
 refunds:unknown,totalCents:number,status:string,detail?:string,
):{facts:RefundFact[];approvedCents:number}{
 if(!Number.isSafeInteger(totalCents)||totalCents<=0)throw new RefundEvidenceError("TOTAL_INVALID");
 if(refunds==null){
   if(detail==="partially_refunded"||status==="partially_refunded"||status==="refunded")
     throw new RefundEvidenceError("REFUND_EVIDENCE_MISSING");
   return {facts:[],approvedCents:0};
 }
 if(!Array.isArray(refunds)||refunds.length>50)throw new RefundEvidenceError("REFUNDS_INVALID");
 const seen=new Set<string>();const facts:RefundFact[]=[];let approvedCents=0;
 for(const raw of refunds){
   if(!raw||typeof raw!=="object")throw new RefundEvidenceError("REFUND_INVALID");
   const item=raw as Record<string,unknown>;
   const id=String(item.id??"");
   if(!/^[A-Za-z0-9_-]{1,130}$/.test(id)||seen.has(id))
     throw new RefundEvidenceError("REFUND_IDENTITY_INVALID");
   seen.add(id);
   const amount=typeof item.amount==="number"?item.amount:NaN;
   const cents=amount*100;
   if(!Number.isFinite(cents)||Math.abs(Math.round(cents)-cents)>0.000001||
     !Number.isSafeInteger(Math.round(cents))||cents<=0)
     throw new RefundEvidenceError("REFUND_AMOUNT_INVALID");
   const statusMap:Record<string,RefundFact["status"]>={
     approved:"approved",pending:"requested",in_process:"requested",
     rejected:"rejected",cancelled:"reversed",canceled:"reversed",
   };
   const mapped=typeof item.status==="string"?statusMap[item.status]:undefined;
   if(!mapped)throw new RefundEvidenceError("REFUND_STATE_UNKNOWN");
   const amountCents=Math.round(cents);
   facts.push({id,amountCents,status:mapped});
   if(mapped==="approved")approvedCents+=amountCents;
 }
 if(!Number.isSafeInteger(approvedCents)||approvedCents>totalCents)
   throw new RefundEvidenceError("REFUND_OVER_TOTAL");
 if(detail==="partially_refunded"&&!(approvedCents>0&&approvedCents<totalCents))
   throw new RefundEvidenceError("PARTIAL_INCONSISTENT");
 if(status==="refunded"&&approvedCents!==totalCents)
   throw new RefundEvidenceError("FULL_INCONSISTENT");
 return {facts,approvedCents};
}
