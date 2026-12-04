/** Integration boundary pinned to Roberto financial-facts.ts @49fa902a80a54cd5f1ed43811c550f92477b548e.
 * FinancialFact has NO sourceJobId and no provider revision: a server-verified
 * billing_private.observations(job_id) is required before projection.
 * No Asaas client, duplicate payment creation or fake receipt is introduced.
 */
import type {CommercialFinancePort,CommercialIntent,TrustedCommercialContext,VerifiedPaymentEvidence} from './contracts.ts';
import {assertTrustedContext,assertUuid,sameProvider} from './offers.ts';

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
