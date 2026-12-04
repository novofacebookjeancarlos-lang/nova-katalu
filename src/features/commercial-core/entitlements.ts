import type {AccessDecision, AccessGrant, ContractSnapshot, CoveragePeriod, PendingCommercialOperation, ResourceUsage} from "./contracts.ts";
import {assertDay, assertServiceCode} from "./offers.ts";

function nextDay(iso: string): string {
  assertDay(iso);
  const d = new Date(`${iso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate()+1);
  return d.toISOString().slice(0,10);
}
export type AccessRequest = Readonly<{
  storeId: string; serviceCode: string; today: string; featureEnabled: boolean;
  baseAccessAllowed: boolean; needsBasePlan: boolean; resource?: string;
  contracts: readonly ContractSnapshot[]; coverage: readonly CoveragePeriod[];
  grants: readonly AccessGrant[]; usage: readonly ResourceUsage[];
  pending?: PendingCommercialOperation;
  /** Temporary and intentionally explicit: caller must confirm legacy access via existing SQL RPC. */
  legacyPaidUntilVerified?: boolean;
}>;
function readUsage(rows: readonly ResourceUsage[], resource?: string): number {
  if (!resource) return 0;
  const selected=rows.filter(r=>r.resource===resource);
  if (selected.length>1) throw Error("USAGE_DUPLICATE");
  const used=selected[0]?.used??0;
  if (!Number.isSafeInteger(used) || used<0) throw Error("USAGE_INVALID");
  return used;
}
function output(status: Omit<AccessDecision,"remaining">): AccessDecision {
  return {...status, remaining:status.limit===null?null:Math.max(0,status.limit-status.used)};
}
/** No coverage inference from the MAX due date: each date must be inside a verified, non-reversed period. */
export function evaluateAccess(req: AccessRequest): AccessDecision {
  assertServiceCode(req.serviceCode); assertDay(req.today);
  if (req.resource) assertServiceCode(req.resource);
  const used=readUsage(req.usage,req.resource);
  const pending=req.pending??"none";
  const denied=(reason:AccessDecision["reason"]) => output({allowed:false,source:"none",reason,until:null,
    limit:null,used,pending,contractId:null});
  if (!req.featureEnabled) return denied("feature_off");
  if (req.needsBasePlan && !req.baseAccessAllowed) return denied("base_required");
  const eligible=req.contracts.filter(c=>c.storeId===req.storeId && c.serviceCode===req.serviceCode);
  if (eligible.length>1) throw Error("CONTRACT_DUPLICATE_RECONCILE");
  const c=eligible[0];
  if (c && (c.status==="suspended" || c.status==="canceled")) return denied("suspended");
  let source:AccessDecision["source"]="none", until:string|null=null,contractId:string|null=null;
  let limits:Readonly<Record<string,number>>={}; let reason:AccessDecision["reason"]="active";
  if (c && (c.status==="active" || c.status==="late") && c.providerId) {
    const scoped=req.coverage.filter(period=>period.contractId===c.id);
    for (const period of scoped) {assertDay(period.startOn);assertDay(period.endOn);
      if (period.startOn>period.endOn) throw Error("COVERAGE_INVALID");}
    const active=scoped.filter(p=>p.state==="settled" && p.startOn<=req.today && p.endOn>=req.today);
    // The processor must materialize reversals against the same charge/period; do not treat reversed charge as settled.
    const valid=active.filter(p=>!scoped.some(r=>r.chargeId===p.chargeId && r.state==="reversed"));
    if (valid.length) {
      source="paid"; until=valid.reduce((max,p)=>p.endOn>max?p.endOn:max,valid[0].endOn);
      contractId=c.id; limits=c.limits;
    } else if (!scoped.length && req.legacyPaidUntilVerified && c.paidUntil && c.paidUntil>=req.today) {
      assertDay(c.paidUntil);source="paid";until=c.paidUntil;contractId=c.id;limits=c.limits;
    } else if (c.status==="late" && !c.cancelAtPeriodEnd && c.graceThrough && c.renewalDueOn) {
      assertDay(c.graceThrough); assertDay(c.renewalDueOn);
      const validSettled=scoped.filter(p=>p.state==="settled" && !scoped.some(r=>r.chargeId===p.chargeId && r.state==="reversed"));
      const latest=validSettled.reduce<CoveragePeriod|null>((max,p)=>max===null||p.endOn>max.endOn?p:max,null);
      // Grace must start the day following the latest verified covered period, not a future invoice or old gap.
      if (latest && nextDay(latest.endOn)===c.renewalDueOn && req.today>=c.renewalDueOn && req.today<=c.graceThrough) {
        source="paid";until=c.graceThrough;contractId=c.id;limits=c.limits;reason="grace";
      }
    }
  }
  if (source==="none") {
    const grants=req.grants.filter(g=>g.storeId===req.storeId && g.serviceCode===req.serviceCode &&
      g.audited && !g.revoked && g.startsOn<=req.today && (g.endsOn===null||g.endsOn>=req.today));
    if (grants.length>1) throw Error("OVERLAPPING_GRANTS_RECONCILE");
    const g=grants[0];if(g){assertDay(g.startsOn);if(g.endsOn)assertDay(g.endsOn);
      source=g.kind;until=g.endsOn;limits=g.limits;}
  }
  if (source==="none")return denied(pending==="payment_pending"?"pending_payment":pending==="reconciling"?"in_reconciliation":c?"expired":"not_contracted");
  const limit=req.resource?limits[req.resource]??null:null;
  if (limit!==null && (!Number.isSafeInteger(limit)||limit<0)) throw Error("LIMIT_INVALID");
  const exhausted=limit!==null && used>=limit;
  return output({allowed:!exhausted,source,reason:exhausted?"limit_reached":reason,until,limit,used,pending,contractId});
}
