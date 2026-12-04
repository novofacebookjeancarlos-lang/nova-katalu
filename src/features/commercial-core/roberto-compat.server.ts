/** Integration boundary pinned to Roberto financial-facts.ts @49fa902a80a54cd5f1ed43811c550f92477b548e.
 * FinancialFact has NO sourceJobId and no provider revision: a server-verified
 * billing_private.observations(job_id) is required before projection.
 * No Asaas client, duplicate payment creation or fake receipt is introduced.
 */
import type {CommercialFinancePort,CommercialIntent,TrustedCommercialContext,VerifiedPaymentEvidence} from './contracts.ts';
import {assertTrustedContext,assertUuid,sameProvider} from './offers.ts';
import type {CommercialDbClient} from './persistence.server.ts';

export type RobertoFinancialFact = Readonly<{
 terms:Readonly<{storeId:string;accountId:string;environment:'sandbox'|'production';contractId:string;
 offerId:string;quoteId:string;priceVersion:string;operationId:string;idempotencyKey:string;
 externalReference:string;price:{cents:number;currency:'BRL'};cadence:'monthly'|'annual'|'one_off';
 method:'pix_monthly'|'recurring_card'|'automatic_pix'|'pix_one_off'}>;
 chargeId:string;observationId:string;observedAt:string;
 state:string;original:{cents:number;currency:'BRL'};
 confirmed:{cents:number;currency:'BRL'}|null;returned:{cents:number;currency:'BRL'}|null;
 coverage:{start:string;endExclusive:string}|null;
 source:'verified_provider_read';reconciliation:'applied'|'review';
}>;

export interface RobertoCommercialGateway {
 /** Only Roberto may implement this through an existing verified provider reservation. */
 prepare(intent:CommercialIntent):Promise<{operationId:string;state:'pending'|'reconciling'|'confirmed'}>;
 /** GET/reconcile by stable externalReference. NEVER POST from the commercial core on retry. */
 recover(intent:CommercialIntent):Promise<{operationId:string;state:'pending'|'reconciling'|'confirmed'}|null>;
 evidence(context:TrustedCommercialContext,operationId:string):Promise<readonly VerifiedPaymentEvidence[]>;
}
/** Strictly delegates all charge creation to Roberto and retries through recovery first. */
export function createRobertoFinancePort(gateway:RobertoCommercialGateway):CommercialFinancePort{
 return {
  async prepareIntent(intent){
   assertUuid(intent.operationId);if(!intent.externalReference||!intent.quoteId)throw Error('COMMERCIAL_INTENT_INVALID');
   const recovered=await gateway.recover(intent);
   if(recovered){if(recovered.operationId!==intent.operationId)throw Error('ROBERTO_RECOVERY_MISMATCH');return recovered;}
   try {const result=await gateway.prepare(intent);
    if(result.operationId!==intent.operationId)throw Error('ROBERTO_OPERATION_MISMATCH');return result;
   }catch(error){
    // A lost remote response is NOT permission to create another Asaas subscription.
    const later=await gateway.recover(intent);
    if(later&&later.operationId===intent.operationId)return later;
    throw error;
   }
  },
  async getVerifiedEvidence(context,operationId){
   assertTrustedContext(context);assertUuid(operationId);
   const items=await gateway.evidence(context,operationId);
   for(const ev of items){if(ev.operationId!==operationId||!sameProvider(ev.provider,context.provider)||ev.verifiedBy!=='asaas_adapter')
    throw Error('ROBERTO_EVIDENCE_SCOPE_MISMATCH');}
   return items;
  }
 };
}

/** A post-settlement, server-only materialization of VERIFIED Roberto evidence.
 * It cannot declare a charge paid: the SQL joins billing_private observations/jobs,
 * public.billing_charges and explicit contract-account proof. No source = no write.
 */
export class CommercialRobertoProjectionAdapter {
 private readonly db:CommercialDbClient;
 constructor(db:CommercialDbClient){this.db=db;}
 async project(fact:RobertoFinancialFact,sourceJobId:number):Promise<'projected'|'review'>{
  if(fact.source!=='verified_provider_read'||!fact.terms.contractId||!fact.chargeId||
     !Number.isSafeInteger(sourceJobId)||sourceJobId<1)throw Error('ROBERTO_FACT_INVALID');
  if(fact.reconciliation!=='applied'||!fact.coverage)return 'review';
  const result=await this.db.rpc<boolean>('commercial_project_verified_charge',{
   p_job:sourceJobId,p_start:fact.coverage.start,p_end:fact.coverage.endExclusive,
   p_store:fact.terms.storeId,p_contract:fact.terms.contractId,
   p_environment:fact.terms.environment,p_account:fact.terms.accountId,p_charge:fact.chargeId});
  if(result.error||result.data!==true)throw Error('COMMERCIAL_PROJECTION_RECONCILE');
  return 'projected';
 }
}
