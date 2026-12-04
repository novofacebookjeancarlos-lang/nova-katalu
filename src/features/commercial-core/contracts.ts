/** Pure commercial domain. Persistence, authorisation and provider verification are adapters. */
export type IsoDay = string; // Strictly validated YYYY-MM-DD at boundaries.
export type ServiceCode = string;
export type MoneyCents = number;
export type BillingCycle = "MONTHLY" | "ONE_TIME";
export type ProviderEnvironment = "production" | "sandbox";
export type ContractStatus = "pending" | "active" | "late" | "suspended" | "canceled";
export type GrantKind = "trial" | "courtesy" | "pilot" | "legacy_lifetime";
export type CommercialResource = string;
export type LimitSnapshot = Readonly<Record<CommercialResource, number>>;

export type CommercialOffer = Readonly<{
  serviceCode: ServiceCode;
  priceVersion: string;
  name: string;
  currency: "BRL";
  cycle: BillingCycle;
  unitCents: MoneyCents;
  minQuantity: number;
  maxQuantity: number;
  sellable: boolean;
  featureEnabled: boolean;
  limits: LimitSnapshot;
}>;

/** Trusted only when retrieved by ID from a server-controlled quote repository. */
export type CommercialQuote = Readonly<{
  id: string;
  storeId: string;
  serviceCode: ServiceCode;
  priceVersion: string;
  currency: "BRL";
  cycle: BillingCycle;
  quantity: number;
  unitCents: MoneyCents;
  totalCents: MoneyCents;
  issuedOn: IsoDay;
  expiresOn: IsoDay;
  limits: LimitSnapshot;
}>;
export type QuoteAcceptance = Readonly<{
  quoteId: string;
  storeId: string;
  expectedTotalCents: MoneyCents;
  expectedPriceVersion: string;
  confirmed: true;
}>;

/** A recurring addon has its own subscriptions row, never a line in the plan charge. */
export type ContractSnapshot = Readonly<{
  id: string;
  storeId: string;
  serviceCode: ServiceCode;
  providerEnvironment: ProviderEnvironment;
  status: ContractStatus;
  cycle: BillingCycle;
  contractedCents: MoneyCents;
  priceVersion: string;
  providerId: string | null;
  paidUntil: IsoDay | null;
  cancelAtPeriodEnd: boolean;
  graceThrough: IsoDay | null;
  renewalDueOn: IsoDay | null;
  limits: LimitSnapshot;
}>;

/** Explicit paid coverage, keyed by the *contract* and verified charge. Inclusive dates. */
export type CoveragePeriod = Readonly<{
  contractId: string;
  startOn: IsoDay;
  endOn: IsoDay;
  chargeId: string;
  state: "settled" | "reversed";
}>;
export type AccessGrant = Readonly<{
  id: string;
  storeId: string;
  serviceCode: ServiceCode;
  kind: GrantKind;
  startsOn: IsoDay;
  endsOn: IsoDay | null;
  revoked: boolean;
  audited: boolean;
  limits: LimitSnapshot;
}>;
export type ResourceUsage = Readonly<{ resource: string; used: number }>;
export type PendingCommercialOperation = "none" | "contracting" | "payment_pending" | "reconciling" | "upgrade_scheduled";
export type AccessDecision = Readonly<{
  allowed: boolean;
  source: "paid" | GrantKind | "none";
  reason: "active" | "grace" | "limit_reached" | "not_contracted" | "feature_off" | "base_required" | "suspended" | "expired" | "pending_payment" | "in_reconciliation";
  until: IsoDay | null;
  limit: number | null;
  used: number;
  remaining: number | null;
  pending: PendingCommercialOperation;
  contractId: string | null;
}>;

export type CommercialIntent = Readonly<{
  idempotencyKey: string;
  quoteId: string;
  storeId: string;
  serviceCode: ServiceCode;
  kind: "recurring" | "one_time";
  currency: "BRL";
  amountCents: MoneyCents;
  priceVersion: string;
  separateSubscription: boolean;
}>;

/** Roberto owns durable intents, payment validation, Asaas operations, ACK and settlement. */
export interface CommercialFinancePort {
  prepareIntent(intent: CommercialIntent): Promise<{operationId: string; state: "pending" | "reconciling"}>;
  readContractCoverage(storeId: string, contractId: string): Promise<readonly CoveragePeriod[]>;
}
/** Never use client-submitted snapshots as these port return values. */
export interface CommercialReadPort {
  loadQuoteById(storeId: string, quoteId: string): Promise<CommercialQuote | null>;
  loadOfferByService(serviceCode: string): Promise<CommercialOffer | null>;
  loadContracts(storeId: string): Promise<readonly ContractSnapshot[]>;
  loadGrants(storeId: string): Promise<readonly AccessGrant[]>;
  loadUsage(storeId: string): Promise<readonly ResourceUsage[]>;
}
