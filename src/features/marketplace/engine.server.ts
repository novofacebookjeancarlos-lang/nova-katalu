import { createHash } from "node:crypto";
import {
  MarketplaceFault, type FaultCode, type JobDisposition, type MarketplaceAdapter,
  type MarketplaceEnvironment, type MarketplaceJob, type MarketplacePorts,
  type MarketplaceScope, type OrderSnapshot, type StockAction, type JobAcknowledgment,
} from "./contract.ts";

const MAX_BATCH = 5;
const MAX_ATTEMPTS = 12;
const safeId = (x: unknown, max = 200): x is string =>
  typeof x === "string" && x.length > 0 && x.length <= max &&
  x === x.trim() && !/[\u0000-\u001f\u007f]/u.test(x);
const safeInt = (x: unknown, min = 0): x is number =>
  typeof x === "number" && Number.isSafeInteger(x) && x >= min && x <= 2147483647;

export function sameScope(a: MarketplaceScope, b: MarketplaceScope): boolean {
  return a.storeId === b.storeId && a.channel === b.channel &&
    a.environment === b.environment && a.accountId === b.accountId;
}

export function stockEventKey(scope: MarketplaceScope, externalOrderId: string,
  action: StockAction, returnId?: string): string {
  if (!safeId(scope.accountId) || !safeId(externalOrderId) ||
      (action === "return" ? !safeId(returnId) : returnId !== undefined))
    throw new MarketplaceFault("INVALID_PROVIDER_DATA");
  return "marketplace:" + createHash("sha256").update("[" + [
    scope.channel, scope.environment, scope.accountId, externalOrderId, action, returnId ?? null,
  ].map(value=>JSON.stringify(value)).join(", ") + "]").digest("hex");
}

/** Quantity is an offer projection, never a second stock balance. */
export function publishableQuantity(onHand: number, reserved: number,
  globalSafety: number, channelMargin: number, allocatedElsewhere: number): number {
  if (![onHand, reserved, globalSafety, channelMargin, allocatedElsewhere].every(x => safeInt(x)))
    throw new MarketplaceFault("INVALID_PROVIDER_DATA");
  return Math.max(0, onHand - reserved - globalSafety - channelMargin - allocatedElsewhere);
}

export async function admitMarketplaceWebhook(adapter: MarketplaceAdapter,
  ports: MarketplacePorts, environment: MarketplaceEnvironment, request: Request):
  Promise<"invalid" | "denied" | "queued" | "duplicate"> {
  const event = await adapter.verifyWebhook(request);
  if (!event || event.environment !== environment || !safeId(event.accountId) ||
      !safeId(event.eventKey) || !safeId(event.resourceKey)) return "invalid";
  const scope = await ports.resolveAccount(adapter.channel, environment, event.accountId);
  if (!scope || scope.channel !== adapter.channel || scope.environment !== environment ||
      scope.accountId !== event.accountId || !safeId(scope.storeId) ||
      !await ports.allowed(scope)) return "denied";
  return ports.admit(scope, event); // ACK only after durable admission or proven duplicate.
}

function validateSnapshot(job: MarketplaceJob, snapshot: OrderSnapshot): void {
  if (snapshot.accountId !== job.scope.accountId || snapshot.environment !== job.scope.environment || snapshot.externalOrderId !== job.resourceKey)
    throw new MarketplaceFault("IDENTITY_MISMATCH");
  if (!safeId(snapshot.externalOrderId) || !safeId(snapshot.version) ||
      !safeInt(snapshot.totalCents) || !Array.isArray(snapshot.lines) ||
      snapshot.lines.length === 0 || snapshot.lines.length > 500 ||
      !["reserved", "sold", "canceled", "return_inspected", "observe"].includes(snapshot.state))
    throw new MarketplaceFault("INVALID_PROVIDER_DATA");
  if (snapshot.state === "return_inspected" && !safeId(snapshot.returnId))
    throw new MarketplaceFault("INVALID_PROVIDER_DATA");
  if (snapshot.lines.some(line => !safeId(line.externalListingId) ||
      typeof line.externalVariantId !== "string" || line.externalVariantId.length > 200 ||
      !safeInt(line.quantity, 1) || !safeInt(line.unitPriceCents)))
    throw new MarketplaceFault("INVALID_PROVIDER_DATA");
}

function disposition(error: unknown, job: MarketplaceJob, now: number): JobDisposition {
  const read = job.kind === "webhook" || job.kind === "reconcile" || job.kind === "orders";
  const code: FaultCode = error instanceof MarketplaceFault ? error.code :
    read ? "TRANSIENT_READ" : "AMBIGUOUS_WRITE";
  const retry = code === "RATE_LIMIT" || code === "TRANSIENT_READ";
  const requested = error instanceof MarketplaceFault ? error.retryAfterSeconds : undefined;
  const seconds = Number.isFinite(requested) ? Math.ceil(requested!) : 60;
  const cooldownUntil = code === "RATE_LIMIT" ? now + Math.max(60, Math.min(43200, seconds)) * 1000 : undefined;
  if (!retry || job.attempts >= MAX_ATTEMPTS)
    return { state: "quarantined", code, ...(cooldownUntil ? { cooldownUntil } : {}) };
  const retryAt = Math.max(now + Math.min(3600, 30 * 2 ** Math.max(0, job.attempts - 1)) * 1000,
    cooldownUntil ?? 0);
  return { state: "retry", code, retryAt, ...(cooldownUntil ? { cooldownUntil } : {}) };
}

async function executeJob(adapter: MarketplaceAdapter, ports: MarketplacePorts,
  job: MarketplaceJob, environment: MarketplaceEnvironment): Promise<JobAcknowledgment|undefined> {
  if (job.scope.channel !== adapter.channel || job.scope.environment !== environment)
    throw new MarketplaceFault("IDENTITY_MISMATCH");
  const active = await ports.resolveAccount(adapter.channel, environment, job.scope.accountId);
  if (!active || !sameScope(active, job.scope) || !await ports.allowed(active))
    throw new MarketplaceFault("CONNECTION_DENIED");
  const access = await ports.getAccess(active);
  if (job.kind === "webhook" || job.kind === "reconcile") {
    const snapshot = await adapter.fetchOrder(access, active, job.resourceKey);
    validateSnapshot(job, snapshot);
    if (await ports.reconcileOrder(job, snapshot) === "needs_review")
      throw new MarketplaceFault("STOCK_REVIEW");
    return;
  }
  if(job.kind==="stock"){
    if(!adapter.setStock||!ports.stockPayload)throw new MarketplaceFault("UNSUPPORTED_OPERATION");
    const projection=await ports.stockPayload(job);
    if(!projection)return undefined;
    await adapter.setStock(access,active,projection);
    return {stockAck:{listingId:projection.listingId,version:projection.version,quantity:projection.quantity}};
  }
  if(job.kind==="publish"){
    if(!adapter.publish||!ports.publicationPayload)throw new MarketplaceFault("UNSUPPORTED_OPERATION");
    const payload=await ports.publicationPayload(job);
    const ack=await adapter.publish(access,active,payload);
    if(ack.variantId!==payload.variantId||ack.requestKey!==job.jobKey||ack.accountId!==active.accountId||
      ack.environment!==active.environment||ack.confirmedStock!==0||!safeId(ack.externalListingId)||
      typeof ack.externalVariantId!=="string"||ack.externalVariantId.length>200||
      (ack.externalProductId!==null&&!safeId(ack.externalProductId))||!["active","paused"].includes(ack.status))
      throw new MarketplaceFault("AMBIGUOUS_WRITE");
    return {publicationAck:ack};
  }
  await adapter.execute(access, job);
}

export async function runMarketplaceBatch(adapter: MarketplaceAdapter, ports: MarketplacePorts,
  environment: MarketplaceEnvironment, options: { limit?: number; now?: () => number } = {}) {
  const limit = options.limit ?? MAX_BATCH;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_BATCH) throw new RangeError("Lote de marketplace inválido.");
  const now = options.now ?? Date.now;
  let claimed = 0, completed = 0, deferred = 0;
  for (let index = 0; index < limit; index++) {
    const job = await ports.claim(adapter.channel, environment);
    if (!job) break;
    claimed++;
    let result: JobDisposition;
    try {
      const ack=await executeJob(adapter, ports, job, environment);
      result = { state: "done", ...ack };
    } catch (error) {
      result = disposition(error, job, now());
    }
    // Never turn an uncertain finalization into another provider call.
    if (!await ports.finish(job, result)) throw Error("MARKETPLACE_LEASE_LOST");
    if (result.state === "done") completed++; else deferred++;
    if (result.state !== "done" && result.cooldownUntil !== undefined) break;
  }
  return { claimed, completed, deferred };
}
