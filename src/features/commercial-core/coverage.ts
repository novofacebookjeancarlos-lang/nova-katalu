import type {CoveragePeriod,ProviderScope} from './contracts.ts';
import {assertDay,assertProviderScope,sameProvider} from './offers.ts';

/** Converts legacy inclusive paid_until into a canonical exclusive endpoint. */
export function dayAfter(inclusiveDay:string):string {
  assertDay(inclusiveDay);
  const d=new Date(`${inclusiveDay}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);
}
export function fromInclusiveCoverage(startOn:string,paidUntil:string):{startOn:string;endExclusive:string} {
  assertDay(startOn);assertDay(paidUntil);
  if(startOn>paidUntil)throw Error('COVERAGE_INVALID');
  return {startOn,endExclusive:dayAfter(paidUntil)};
}
export function coverageContains(period:Pick<CoveragePeriod,'startOn'|'endExclusive'>,today:string):boolean {
  assertDay(period.startOn);assertDay(period.endExclusive);assertDay(today);
  if(period.startOn>=period.endExclusive)throw Error('COVERAGE_INVALID');
  return period.startOn<=today&&today<period.endExclusive;
}
/** A payment can be partially refunded without cancelling all coverage. Dispute requires review. */
export function coverageEffective(period:CoveragePeriod):boolean {
  if(!period.evidenceVerified)return false;
  if(period.disposition!=='retain')return false;
  return period.financialState==='confirmed'||period.financialState==='partially_refunded';
}
export function validateCoverage(period:CoveragePeriod,storeId:string,provider:ProviderScope):void {
  assertProviderScope(period.provider);
  if(period.storeId!==storeId||!sameProvider(period.provider,provider))throw Error('COVERAGE_SCOPE_MISMATCH');
  assertDay(period.startOn);assertDay(period.endExclusive);
  if(period.startOn>=period.endExclusive||!period.contractId||!period.chargeId||
    !['retain','revoke','review'].includes(period.disposition)||
    !['pending','confirmed','partially_refunded','refunded','disputed','chargeback','reversed'].includes(period.financialState)||
    typeof period.evidenceVerified!=='boolean')throw Error('COVERAGE_INVALID');
}
/** The newest adjudication for the same verified charge must not leave old coverage usable. */
export function activeVerifiedPeriods(periods:readonly CoveragePeriod[],storeId:string,provider:ProviderScope,today:string):CoveragePeriod[] {
  assertDay(today);
  for(const p of periods)validateCoverage(p,storeId,provider);
  const revoked=new Set(periods.filter(p=>p.disposition!=='retain'||
    ['reversed','refunded','chargeback','disputed'].includes(p.financialState)).map(p=>p.chargeId));
  return periods.filter(p=>coverageEffective(p)&&!revoked.has(p.chargeId)&&coverageContains(p,today));
}
