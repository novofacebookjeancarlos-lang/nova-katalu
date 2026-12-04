import type {AccessDecision,AccessGrant,CommercialAction,ContractSnapshot,CoveragePeriod,PendingCommercialOperation,ProviderScope,ResourceQuota,ResourceUsage} from './contracts.ts';
import {assertDay,assertProviderScope,assertServiceCode,sameProvider} from './offers.ts';
import {activeVerifiedPeriods,dayAfter,validateCoverage,effectiveFinancialObservations,type FinancialObservation} from './coverage.ts';

export type AccessRequest=Readonly<{
  storeId:string;serviceCode:string;today:string;provider:ProviderScope;
  featureEnabled:boolean;baseAccessAllowed:boolean;needsBasePlan:boolean;
  action:CommercialAction;resource?:string;requestedQuantity?:number;
  contracts:readonly ContractSnapshot[];coverage:readonly CoveragePeriod[];
  grants:readonly AccessGrant[];usage:readonly ResourceUsage[];financialObservations?:readonly FinancialObservation[];
  pending?:PendingCommercialOperation;
  /** Legacy fallback is allowed ONLY when current SQL RPC verified same tenant and provider. */
  /** MUST originate from a per-contract financial RPC, never a global access bool. */
  verifiedLegacyContracts?:readonly string[];
}>;
function identity(req:AccessRequest) {return {storeId:req.storeId,provider:req.provider,serviceCode:req.serviceCode,action:req.action,resource:req.resource??null};}
function denial(req:AccessRequest,reason:AccessDecision['reason'],pending:PendingCommercialOperation,used:number|null=null):AccessDecision {
  return {...identity(req),allowed:false,source:'none',reason,untilExclusive:null,limit:null,used,remaining:null,
    requestedQuantity:req.requestedQuantity??(req.action==='read'||req.action==='delete'?0:1),pending,contractId:null,grantId:null};
}
function candidate(c:ContractSnapshot,req:AccessRequest):boolean {
  return c.storeId===req.storeId&&c.serviceCode===req.serviceCode&&sameProvider(c.provider,req.provider);
}
function validatedUsage(req:AccessRequest,resource:string):number|null {
  const rows=req.usage.filter(row=>row.storeId===req.storeId&&row.resource===resource&&sameProvider(row.provider,req.provider));
  if(rows.length>1)throw Error('DUPLICATE_METER');
  if(!rows.length)return null;
  const meter=rows[0]!;const used=meter.used;
  if(!Number.isSafeInteger(used)||used<0||!meter.version)throw Error('USAGE_INVALID');
  return used;
}
function stateForContract(c:ContractSnapshot,req:AccessRequest):{untilExclusive:string;grace:boolean}|null {
  if(c.administrativeSuspended||c.status==='pending'||c.status==='suspended'||
    ['refunded','reversed','chargeback','disputed'].includes(c.financialState))return null;
  const history=req.coverage.filter(p=>p.contractId===c.id && p.storeId===req.storeId && sameProvider(p.provider,req.provider));
  const active=activeVerifiedPeriods(history,req.storeId,req.provider,req.today,req.financialObservations??[]);
  if(active.length){return {untilExclusive:active.map(x=>x.endExclusive).sort().at(-1)!,grace:false};}
  // An effective cancellation prevents *future* renewal, never rewrites previously paid coverage.
  if(!history.length&&req.verifiedLegacyContracts?.includes(c.id)&&c.providerId&&c.paidUntil&&
    (c.status==='active'||c.status==='late'||c.status==='canceled')){
    assertDay(c.paidUntil);
    if(req.today<=c.paidUntil)return {untilExclusive:dayAfter(c.paidUntil),grace:false};
  }
  if(c.status!=='late'||!c.delinquent||!c.providerId||c.renewalDisabledAt||
     !c.graceThrough||!c.renewalDueOn||!history.length)return null;
  assertDay(c.graceThrough);assertDay(c.renewalDueOn);
  for(const p of history)validateCoverage(p,req.storeId,req.provider);
  const settled=history.filter(p=>p.disposition==='retain'&&p.evidenceVerified&&
    ['confirmed','partially_refunded'].includes(p.financialState)&&
    activeVerifiedPeriods([p],req.storeId,req.provider,p.startOn,req.financialObservations??[]).length>0);
  const latest=settled.sort((a,b)=>b.endExclusive.localeCompare(a.endExclusive))[0];
  if(latest&&latest.endExclusive===c.renewalDueOn&&req.today>=c.renewalDueOn&&req.today<=c.graceThrough){
    // A later refund/dispute of the latest period forbids implicit grace.
    if(!activeVerifiedPeriods(history,req.storeId,req.provider,latest.startOn,req.financialObservations??[]).some(p=>p.chargeId===latest.chargeId))return null;
    return {untilExclusive:dayAfter(c.graceThrough),grace:true};
  }
  return null;
}
/** Read/delete never consume quotas. Create/consume/update require quota + observed meter. */
export function evaluateAccess(req:AccessRequest):AccessDecision {
  assertProviderScope(req.provider);assertDay(req.today);assertServiceCode(req.serviceCode);
  if(!req.storeId)throw Error('STORE_REQUIRED');
  if(req.resource)assertServiceCode(req.resource);
  if(!['read','delete','create','consume','update'].includes(req.action))throw Error('ACTION_INVALID');
  const writing=req.action==='create'||req.action==='consume'||req.action==='update';
  const quantity=req.requestedQuantity??(writing?1:0);
  if(!Number.isSafeInteger(quantity)||(writing?quantity<1:quantity!==0))throw Error('REQUEST_QUANTITY_INVALID');
  const pending=req.pending??'none';
  if(!req.featureEnabled)return denial(req,'feature_off',pending);
  if(req.needsBasePlan&&!req.baseAccessAllowed)return denial(req,'base_required',pending);
  // Never use sandbox contracts, coverage or meters in production (or across Asaas accounts).
  const contracts=req.contracts.filter(c=>candidate(c,req));
  if(contracts.some(c=>c.administrativeSuspended && (c.status!=='canceled' ||
      stateForContract({...c,administrativeSuspended:false},req)!==null)))return denial(req,'suspended',pending);
  const effective=contracts.map(c=>({c,period:stateForContract(c,req)})).filter(x=>x.period!==null);
  if(effective.length>1)throw Error('OVERLAPPING_CONTRACTS_RECONCILE');
  const selected=effective[0];
  let source:AccessDecision['source']='none';
  let untilExclusive:string|null=null;let limits:Readonly<Record<string,ResourceQuota>>={};
  let contractId:string|null=null;let grantId:string|null=null;let reason:AccessDecision['reason']='active';
  if(selected&&selected.period){source='paid';untilExclusive=selected.period.untilExclusive;
    reason=selected.period.grace?'grace':'active';limits=selected.c.limits;contractId=selected.c.id;}
  if(source==='none'){
    const grants=req.grants.filter(g=>g.storeId===req.storeId&&g.serviceCode===req.serviceCode&&
      sameProvider(g.provider,req.provider)&&g.audited&&!g.revoked&&g.startsOn<=req.today&&
      (g.endExclusive===null||req.today<g.endExclusive));
    if(grants.length>1)throw Error('OVERLAPPING_GRANTS_RECONCILE');
    if(grants[0]){const g=grants[0];assertDay(g.startsOn);if(g.endExclusive)assertDay(g.endExclusive);
      source=g.kind;untilExclusive=g.endExclusive;limits=g.limits;grantId=g.id;}
  }
  if(source==='none'){
    const admin=contracts.some(c=>c.administrativeSuspended);
    const newest=effectiveFinancialObservations(req.financialObservations??[],req.storeId,req.provider);
    const review=contracts.some(c=>c.financialState==='disputed'||c.financialState==='chargeback') ||
      [...newest.values()].some(o=>contracts.some(c=>c.id===o.contractId)&&o.disposition==='review');
    return denial(req,admin?'suspended':review?'under_review':pending==='payment_pending'?'pending_payment':
      pending==='reconciling'?'in_reconciliation':contracts.length?'expired':'not_contracted',pending);
  }
  const quota=req.resource?limits[req.resource]:undefined;
  const measured=req.resource?validatedUsage(req,req.resource):null;
  if(!writing)return {...identity(req),allowed:true,source,reason,untilExclusive,limit:quota??null,used:measured,
    remaining:typeof quota==='number'&&measured!==null?Math.max(0,quota-measured):quota==='unlimited'?'unlimited':null,
    requestedQuantity:0,pending,contractId,grantId};
  if(!req.resource||quota===undefined)return {...identity(req),allowed:false,source,reason:'quota_missing',untilExclusive,limit:null,used:measured,
    remaining:null,requestedQuantity:quantity,pending,contractId,grantId};
  if(quota!=='unlimited'&&(!Number.isSafeInteger(quota)||quota<0))throw Error('QUOTA_INVALID');
  if(measured===null)return {...identity(req),allowed:false,source,reason:'meter_missing',untilExclusive,limit:quota,used:null,
    remaining:null,requestedQuantity:quantity,pending,contractId,grantId};
  const enough=quota==='unlimited'||measured+quantity<=quota;
  return {...identity(req),allowed:enough,source,reason:enough?reason:'limit_reached',untilExclusive,limit:quota,used:measured,
    remaining:quota==='unlimited'?'unlimited':Math.max(0,quota-measured),requestedQuantity:quantity,pending,contractId,grantId};
}
