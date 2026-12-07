/** Internal, provider-neutral contracts. No production composition in M2a. */
export type MarketplaceChannel = "mercado_livre" | "shopee" | "tiktok_shop";
export type MarketplaceEnvironment = "sandbox" | "production";
export type MarketplaceScope = Readonly<{
  storeId: string; channel: MarketplaceChannel;
  environment: MarketplaceEnvironment; accountId: string;
}>;
export type MarketplaceEvent = Readonly<{
  accountId: string; environment: MarketplaceEnvironment;
  eventKey: string; resourceKey: string;
}>;
export type MarketplaceKind = "webhook" | "reconcile" | "publish" | "update" |
  "pause" | "close" | "stock" | "price" | "orders";
export type MarketplaceJob = Readonly<{
  id: string; scope: MarketplaceScope; kind: MarketplaceKind;
  jobKey: string; resourceKey: string; attempts: number; leaseId: string;
  desiredVersion?: number;
}>;
export type OrderLine = Readonly<{
  externalListingId: string; externalVariantId: string;
  quantity: number; unitPriceCents: number;
}>;
export type StockAction = "reserve" | "release" | "sale" | "return";
export type OrderSnapshot = Readonly<{
  accountId: string; environment: MarketplaceEnvironment;
  externalOrderId: string; version: string;
  state: "reserved" | "sold" | "canceled" | "return_inspected" | "observe";
  totalCents: number; lines: readonly OrderLine[];
  returnId?: string;
}>;
export type OrderOutcome = "applied" | "already_applied" | "needs_review";
export type FaultCode = "AUTH_REQUIRED" | "RATE_LIMIT" | "INVALID_PROVIDER_DATA" |
  "CONNECTION_DENIED" | "IDENTITY_MISMATCH" | "AMBIGUOUS_WRITE" |
  "TRANSIENT_READ" | "STOCK_REVIEW" | "UNSUPPORTED_OPERATION";
export class MarketplaceFault extends Error {
  readonly code: FaultCode;
  readonly retryAfterSeconds?: number;
  constructor(code: FaultCode, retryAfterSeconds?: number) {
    super(code); this.name = "MarketplaceFault"; this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
export type StockProjection = Readonly<{listingId:string;version:number;quantity:number;externalListingId:string;externalVariantId:string;externalProductId:string|null}>;
export type StockAck = Readonly<{listingId:string;version:number;quantity:number}>;
export type PublicationPayload = Readonly<{variantId:string;productId:string;name:string;label:string;description:string;priceCents:number;
  photos:readonly string[];variantPhoto:string|null;sku:string|null;barcode:string|null;attributes:Record<string,unknown>;requestKey:string;initialStock:0}>;
export type PublicationAck = Readonly<{variantId:string;requestKey:string;accountId:string;environment:MarketplaceEnvironment;
  externalListingId:string;externalVariantId:string;externalProductId:string|null;status:"active"|"paused";confirmedStock:0}>;
export type JobAcknowledgment = {stockAck:StockAck}|{publicationAck:PublicationAck};
export type JobDisposition =
  | Readonly<{ state: "done"; stockAck?:StockAck; publicationAck?:PublicationAck }>
  | Readonly<{ state: "retry"; code: FaultCode; retryAt: number; cooldownUntil?: number }>
  | Readonly<{ state: "quarantined"; code: FaultCode; cooldownUntil?: number }>;

/** Adapter must verify the raw request and decode only its provider protocol.
 * No adapter may write orders, listings, tokens or stock directly.
 * Remote writes must reconcile unknown delivery, not blindly replay. */
export interface MarketplaceAdapter {
  readonly channel: MarketplaceChannel;
  verifyWebhook(request: Request): Promise<MarketplaceEvent | null>;
  fetchOrder(access: string, scope: MarketplaceScope, resourceKey: string): Promise<OrderSnapshot>;
  execute(access: string, job: MarketplaceJob): Promise<void>;
  /** Must prove acceptance; an uncertain write throws AMBIGUOUS_WRITE. */
  setStock?(access:string,scope:MarketplaceScope,projection:StockProjection):Promise<void>;
  /** Return only an explicitly verified publication at zero offered quantity. */
  publish?(access:string,scope:MarketplaceScope,payload:PublicationPayload):Promise<PublicationAck>;
}

/** Production implementations MUST bind the existing data authorities.
 * These ports are NOT a parallel production repository:
 * resolve/credential -> commerce_connections + provider-token / OAuth crypto;
 * claim/admit/finish -> marketplace_jobs + commerce_channels;
 * reconcile -> orders + commerce_order_listings + commerce_apply_stock_operation.
 * In particular, reconcileOrder must validate the lease and apply the order and
 * stock effects in one transaction, or use a proven transactional outbox.
 * finish must check current lease and persist cooldown atomically when supplied.
 * No real implementation is wired until the M1 production gate is satisfied. */
export interface MarketplacePorts {
  resolveAccount(channel: MarketplaceChannel, environment: MarketplaceEnvironment,
    accountId: string): Promise<MarketplaceScope | null>;
  allowed(scope: MarketplaceScope): Promise<boolean>;
  admit(scope: MarketplaceScope, event: MarketplaceEvent): Promise<"queued" | "duplicate">;
  claim(channel: MarketplaceChannel, environment: MarketplaceEnvironment): Promise<MarketplaceJob | null>;
  getAccess(scope: MarketplaceScope): Promise<string>;
  reconcileOrder(job: MarketplaceJob, snapshot: OrderSnapshot): Promise<OrderOutcome>;
  finish(job: MarketplaceJob, disposition: JobDisposition): Promise<boolean>;
  scheduleStock?(channel:MarketplaceChannel,environment:MarketplaceEnvironment,limit:number):Promise<number>;
  stockPayload?(job:MarketplaceJob):Promise<StockProjection|null>;
  enqueuePublication?(scope:MarketplaceScope,variantId:string,requestId:string):Promise<"queued"|"duplicate">;
  publicationPayload?(job:MarketplaceJob):Promise<PublicationPayload>;
}
