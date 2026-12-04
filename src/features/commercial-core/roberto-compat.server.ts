/** Integration boundary reviewed against Roberto billing gateway @18836a0d5b5a9f4ca262e43c5dcaa8a423497df4.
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
  async recoverIntent(intent){
   const recovered=await gateway.recover(intent);
   if(recovered&&recovered.operationId!==intent.operationId)throw Error('ROBERTO_RECOVERY_MISMATCH');
   return recovered??{operationId:intent.operationId,state:'reconciling'};
  },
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
