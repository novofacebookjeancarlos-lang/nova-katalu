import type {CoveragePeriod,ProviderScope,FinancialState} from './contracts.ts';
import {assertDay,assertProviderScope,sameProvider} from './offers.ts';

export type FinancialObservation=Readonly<{
  observationId:string;chargeId:string;contractId:string;storeId:string;provider:ProviderScope;
  /** Monotonic provider observation revision, committed by the finance adapter after re-reading Asaas. */
  revision:number; observedAt:string; financialState:FinancialState;
  disposition:'retain'|'revoke'|'review'; evidenceVerified:boolean;
  grossCents:number;refundedCents:number; compensatesObservationId?:string|null;
}>;
export function dayAfter(inclusiveDay:string):string {
  assertDay(inclusiveDay);const d=new Date(`${inclusiveDay}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);
}
export function fromInclusiveCoverage(startOn:string,paidUntil:string):{startOn:string;endExclusive:string} {
  assertDay(startOn);assertDay(paidUntil);if(startOn>paidUntil)throw Error('COVERAGE_INVALID');
  return {startOn,endExclusive:dayAfter(paidUntil)};
}
export function coverageContains(period:Pick<CoveragePeriod,'startOn'|'endExclusive'>,today:string):boolean {
  assertDay(period.startOn);assertDay(period.endExclusive);assertDay(today);
  if(period.startOn>=period.endExclusive)throw Error('COVERAGE_INVALID');
  return period.startOn<=today&&today<period.endExclusive;
}
export function validateCoverage(p:CoveragePeriod,storeId:string,provider:ProviderScope):void {
  assertProviderScope(p.provider);
  if(p.storeId!==storeId||!sameProvider(p.provider,provider))throw Error('COVERAGE_SCOPE_MISMATCH');
  assertDay(p.startOn);assertDay(p.endExclusive);
  if(p.startOn>=p.endExclusive||!p.contractId||!p.chargeId||
    !['retain','revoke','review'].includes(p.disposition)||
    !['pending','confirmed','partially_refunded','refunded','disputed','chargeback','reversed'].includes(p.financialState)||
    typeof p.evidenceVerified!=='boolean')throw Error('COVERAGE_INVALID');
}
/** No event-time ordering: verified provider revision is monotone per financial charge. */
export function effectiveFinancialObservations(observations:readonly FinancialObservation[],storeId:string,provider:ProviderScope):Map<string,FinancialObservation>{
  const last=new Map<string,FinancialObservation>();const seen=new Map<string,string>();
  for(const o of observations){
    if(o.storeId!==storeId||!sameProvider(o.provider,provider))throw Error('FINANCE_SCOPE_MISMATCH');
    if(!o.evidenceVerified||!o.observationId||!o.chargeId||!o.contractId||
       !Number.isSafeInteger(o.revision)||o.revision<1||!Number.isSafeInteger(o.grossCents)||o.grossCents<1||
       !Number.isSafeInteger(o.refundedCents)||o.refundedCents<0||o.refundedCents>o.grossCents||
       Number.isNaN(Date.parse(o.observedAt)))throw Error('FINANCE_OBSERVATION_INVALID');
    if(!['retain','revoke','review'].includes(o.disposition))throw Error('FINANCE_OBSERVATION_INVALID');
    const key=`${o.contractId}:${o.chargeId}`;
    const sig=JSON.stringify([o.observationId,o.financialState,o.disposition,o.grossCents,o.refundedCents]);
    const duplicate=seen.get(`${key}:${o.revision}`);
    if(duplicate!==undefined&&duplicate!==sig)throw Error('FINANCE_REVISION_CONFLICT');
    seen.set(`${key}:${o.revision}`,sig);
    const previous=last.get(key);
    if(!previous||o.revision>previous.revision)last.set(key,o);
  }
  return last;
}
/** Coverage rows are immutable facts; latest adjudication (not any old negative event) decides. */
export function activeVerifiedPeriods(periods:readonly CoveragePeriod[],storeId:string,provider:ProviderScope,today:string,
 observations:readonly FinancialObservation[]=[]):CoveragePeriod[]{
  assertDay(today);
  for(const p of periods)validateCoverage(p,storeId,provider);
  const latest=effectiveFinancialObservations(observations,storeId,provider);
  return periods.filter(p=>{
    if(!coverageContains(p,today)||!p.evidenceVerified)return false;
    const o=latest.get(`${p.contractId}:${p.chargeId}`);
    if(o)return o.disposition==='retain'&&['confirmed','partially_refunded'].includes(o.financialState);
    // Legacy projections: a review/reversal wins over a historical settled projection;
    // recover only once a NEW, VERIFIED revision arrives in observations.
    const same=periods.filter(x=>x.contractId===p.contractId&&x.chargeId===p.chargeId);
    return same.length===1&&p.disposition==='retain'&&['confirmed','partially_refunded'].includes(p.financialState);
  });
}
