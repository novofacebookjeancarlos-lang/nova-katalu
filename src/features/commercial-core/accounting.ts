import type {VerifiedPaymentEvidence,ContractSnapshot} from './contracts.ts';
import {assertCents,assertProviderScope} from './offers.ts';
/** Cash receipt indicator, not earned revenue or an accounting recognition policy. */
export function confirmedCashCents(evidence:VerifiedPaymentEvidence):number {
  assertProviderScope(evidence.provider);assertCents(evidence.grossCents);assertCents(evidence.refundedCents,true);
  if(evidence.refundedCents>evidence.grossCents)throw Error('REFUND_OVERFLOW');
  if(evidence.verifiedBy!=='asaas_adapter'||!evidence.verifiedAt)throw Error('FINANCIAL_EVIDENCE_REQUIRED');
  if(evidence.state==='confirmed'||evidence.state==='partially_refunded')return evidence.grossCents-evidence.refundedCents;
  return 0;
}
/** Commercial MRR snapshot, not cash received and not recognized financial revenue. */
export function contractedMrrCents(contracts:readonly ContractSnapshot[]):number {
  let cents=0;
  for(const c of contracts){
    assertCents(c.contractedCents);
    if(c.cycle==='MONTHLY'&&!c.renewalDisabledAt&&c.status==='active'&&!c.administrativeSuspended)
      cents+=c.contractedCents;
  }
  if(!Number.isSafeInteger(cents))throw Error('CENTS_INVALID');
  return cents;
}
