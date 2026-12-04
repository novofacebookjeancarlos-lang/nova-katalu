/** Commercial domain only: no provider SDK, browser, database or framework imports. */
import type {FinancialObservation} from './coverage.ts';

export type IsoDay = string;
export type ServiceCode = string;
export type MoneyCents = number;
export type BillingCycle = 'MONTHLY' | 'ONE_TIME';
export type ProviderEnvironment = 'production' | 'sandbox';
export type ProviderScope = Readonly<{ environment: ProviderEnvironment; accountId: string }>;
export type ContractStatus = 'pending' | 'active' | 'late' | 'suspended' | 'canceled';
export type FinancialState = 'pending' | 'confirmed' | 'partially_refunded' | 'refunded' | 'disputed' | 'chargeback' | 'reversed';
export type GrantKind = 'trial' | 'courtesy' | 'pilot' | 'legacy_lifetime';
export type ResourceQuota = number | 'unlimited';
export type LimitSnapshot = Readonly<Record<string, ResourceQuota>>;

export type CommercialOffer = Readonly<{
  id: string; serviceCode: ServiceCode; priceVersion: string; name: string;
  currency: 'BRL'; cycle: BillingCycle; unitCents: MoneyCents;
  minQuantity: number; maxQuantity: number; sellable: boolean;
  featureEnabled: boolean; limits: LimitSnapshot;
}>;
/** A quote MUST be loaded from trusted persistence; this shape is not a browser input. */
export type CommercialQuote = Readonly<{
  id: string; storeId: string; actorId: string; offerId: string;
  provider: ProviderScope; serviceCode: ServiceCode; priceVersion: string;
  currency: 'BRL'; cycle: BillingCycle; quantity: number;
  unitCents: MoneyCents; totalCents: MoneyCents;
  issuedOn: IsoDay; expiresOn: IsoDay; limits: LimitSnapshot;
}>;
/** Only quote ID, operation ID and confirmation claims are accepted from a request. */
export type QuoteAcceptance = Readonly<{
  quoteId: string; operationId: string;
  expectedTotalCents: MoneyCents; expectedPriceVersion: string; confirmed: true;
}>;
export type TrustedCommercialContext = Readonly<{
  storeId: string; actorId: string; provider: ProviderScope;
  /** Authorization for this tenant and actor has been checked by the server boundary. */
  authorized: true;
}>;

/** A canceled contract is historical unless its previously paid coverage remains effective. */
export type ContractSnapshot = Readonly<{
  id: string; storeId: string; serviceCode: ServiceCode; provider: ProviderScope;
  status: ContractStatus; financialState: FinancialState;
  cycle: BillingCycle; contractedCents: MoneyCents; priceVersion: string;
  providerId: string | null; paidUntil: IsoDay | null;
  cancellationRequestedAt: string | null; renewalDisabledAt: string | null;
  cancellationEffectiveOn: IsoDay | null;
  administrativeSuspended: boolean; delinquent: boolean;
  graceThrough: IsoDay | null; renewalDueOn: IsoDay | null;
  limits: LimitSnapshot;
}>;
/** Canonical interval [startOn, endExclusive). No inclusive paid_until dates here. */
export type CoveragePeriod = Readonly<{
  contractId: string; storeId: string; provider: ProviderScope;
  chargeId: string; startOn: IsoDay; endExclusive: IsoDay;
  financialState: FinancialState;
  /** Explicit financial adjudication: a partial refund does not imply revocation. */
  disposition: 'retain' | 'revoke' | 'review';
  evidenceVerified: boolean;
}>;
export type AccessGrant = Readonly<{
  id: string; storeId: string; serviceCode: ServiceCode; provider: ProviderScope;
  kind: GrantKind; startsOn: IsoDay; endExclusive: IsoDay | null;
  revoked: boolean; audited: boolean; limits: LimitSnapshot;
}>;
export type ResourceUsage = Readonly<{
  storeId: string; provider: ProviderScope; resource: string;
  used: number; version: string;
}>;
export type CommercialAction = 'read' | 'delete' | 'create' | 'consume' | 'update';
export type PendingCommercialOperation = 'none' | 'contracting' | 'payment_pending' | 'reconciling' | 'upgrade_scheduled';
export type AccessDecision = Readonly<{
  storeId: string; provider: ProviderScope; serviceCode: ServiceCode;
  action: CommercialAction; resource: string | null;
  allowed: boolean; source: 'paid' | GrantKind | 'none';
  reason: 'active' | 'grace' | 'limit_reached' | 'quota_missing' | 'meter_missing' |
    'not_contracted' | 'feature_off' | 'base_required' | 'suspended' |
    'expired' | 'pending_payment' | 'in_reconciliation' | 'under_review';
  untilExclusive: IsoDay | null;
  limit: ResourceQuota | null; used: number | null; remaining: ResourceQuota | null;
  requestedQuantity: number; pending: PendingCommercialOperation; contractId: string | null; grantId: string | null;
}>;

/** Finance adapter must verify remote identity/value/metadata before marking evidence verified. */
export type VerifiedPaymentEvidence = Readonly<{
  evidenceId: string; provider: ProviderScope; providerPaymentId: string;
  contractId: string | null; operationId: string; externalReference: string;
  currency: 'BRL'; grossCents: MoneyCents; refundedCents: MoneyCents;
  state: FinancialState; verifiedAt: string; verifiedBy: 'asaas_adapter';
}>;
export type CommercialIntent = Readonly<{
  id: string; operationId: string; idempotencyKey: string;
  quoteId: string; offerId: string; storeId: string; actorId: string;
  provider: ProviderScope; serviceCode: ServiceCode;
  kind: 'recurring' | 'one_time'; currency: 'BRL'; amountCents: MoneyCents;
  priceVersion: string; externalReference: string; separateSubscription: boolean;
}>;
export type AcceptedOperation = Readonly<{
  operationId: string; idempotencyKey: string; storeId: string; actorId: string;
  provider: ProviderScope; requestFingerprint: string;
  intent: CommercialIntent; state: 'reserved' | 'pending' | 'reconciling' | 'confirmed' | 'failed';
  /** True when the same quote was already accepted, even with another operation key. */
  reused?: boolean;
}>;

/** Every adapter MUST scope reads by both tenant and provider environment/account. */
export interface CommercialReadPort {
  loadQuoteById(context: TrustedCommercialContext, quoteId: string): Promise<{quote: CommercialQuote; integrityVerified: true} | null>;
  loadOfferById(offerId: string): Promise<CommercialOffer | null>;
  loadContracts(storeId: string, provider: ProviderScope): Promise<readonly ContractSnapshot[]>;
  loadGrants(storeId: string, provider: ProviderScope): Promise<readonly AccessGrant[]>;
  loadUsage(storeId: string, provider: ProviderScope): Promise<readonly ResourceUsage[]>;
  loadCoverage(storeId: string, provider: ProviderScope): Promise<readonly CoveragePeriod[]>;
  loadFinancialObservations?(storeId: string, provider: ProviderScope): Promise<readonly FinancialObservation[]>;
  verifyLegacyPaidUntil?(storeId: string, contractId: string, provider: ProviderScope): Promise<boolean>;
}
/** Transactions, uniqueness, lock and recovery belong to persistent adapters. */
export interface CommercialWritePort {
  findAcceptedByIdempotency(context: TrustedCommercialContext, idempotencyKey: string): Promise<AcceptedOperation | null>;
  /** Persist quote in ONE transaction using server-owned offer price and current availability. */
  createQuoteAtomic?(context: TrustedCommercialContext, offerId: string, quantity: number, expiresOn: IsoDay): Promise<CommercialQuote>;
  /** No state advance without verified finance evidence and locked SQL record. */
  transitionOperationAtomic?(context: TrustedCommercialContext, operationId: string, expected: AcceptedOperation["state"], next: AcceptedOperation["state"], evidenceId: string | null): Promise<AcceptedOperation>;
  /** Serializes by quote regardless of operation key. Revalidates auth, quote, published offer,
   * clock/expiry, environment/account and existing contract WITHIN the same SQL transaction. */
  acceptQuoteAtomic(context: TrustedCommercialContext, input: QuoteAcceptance, at: string): Promise<AcceptedOperation>;
  bindVerifiedContract?(context: TrustedCommercialContext, contractId: string, sourceJobId: number): Promise<void>;

}
/** Roberto's boundary: this module never calls Asaas or writes financial evidence. */
export interface CommercialFinancePort {
  prepareIntent(intent: CommercialIntent): Promise<{operationId: string; state: 'pending' | 'reconciling' | 'confirmed'}>;
  /** Status refresh must never call provider POST. */
  recoverIntent?(intent: CommercialIntent): Promise<{operationId: string; state: 'pending' | 'reconciling' | 'confirmed'}>;
  getVerifiedEvidence(context: TrustedCommercialContext, operationId: string): Promise<readonly VerifiedPaymentEvidence[]>;
}
export type UsageReservation = Readonly<{
  operationId: string; storeId: string; provider: ProviderScope; contractId: string | null;
  resource: string; requestedQuantity: number; limit: ResourceQuota; grantId: string | null;
}>;
export interface CommercialUsagePort {
  /** One PostgreSQL transaction locks the meter/contract, enforces capacity and idempotency,
   * and persists the reservation. Never read-then-write without a lock. */
  /** Re-read entitlement, coverage, grants, suspension, meter and outstanding reservations
   * under an advisory/row lock. The limit in input is a hint, never authoritative. */
  reserveAtomic(input: UsageReservation): Promise<{reservationId: string; usedAfter: number; reused: boolean}>;
  commitAtomic(reservationId: string, operationId: string, resourceId?: string): Promise<void>;
  releaseAtomic(reservationId: string, operationId: string): Promise<void>;
}
