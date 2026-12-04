import type {ContractSnapshot,ResourceQuota,VerifiedPaymentEvidence} from './contracts.ts';
import {assertCents} from './offers.ts';

export type ChangeDecision=Readonly<{
 timing:'unchanged'|'next_cycle'|'blocked';
 reductions:ReadonlyArray<{resource:string;used:number;target:number}>;
}>;
/** Policy for THIS new engine only; existing paid-upgrade paths remain unchanged.
 * Both upgrades and downgrades are scheduled for the next cycle, without proration. */
export function assessChange(current:ContractSnapshot,target:Pick<ContractSnapshot,'serviceCode'|'contractedCents'|'limits'>,
 usage:Readonly<Record<string,number>>):ChangeDecision {
 if(current.serviceCode!==target.serviceCode)throw Error('SERVICE_CHANGE_INVALID');
 assertCents(current.contractedCents);assertCents(target.contractedCents);
 if(current.status!=='active'&&current.status!=='late')throw Error('CONTRACT_NOT_ACTIVE');
 const reductions:Array<{resource:string;used:number;target:number}>=[];
 let changed=target.contractedCents!==current.contractedCents;
 for(const name of new Set([...Object.keys(current.limits),...Object.keys(target.limits)])){
   const before=current.limits[name],after=target.limits[name],used=usage[name];
   // Missing usage must not silently allow a limit reduction.
   if(after===undefined){if(before!==undefined)throw Error('TARGET_QUOTA_UNSPECIFIED');continue;}
   if(before===undefined)throw Error('CURRENT_QUOTA_UNSPECIFIED');
   if(typeof used!=='number'||!Number.isSafeInteger(used)||used<0)throw Error('USAGE_UNAVAILABLE');
   const oldMax=before==='unlimited'?Infinity:before;
   const newMax=after==='unlimited'?Infinity:after;
   if(!Number.isSafeInteger(oldMax)&&oldMax!==Infinity||!Number.isSafeInteger(newMax)&&newMax!==Infinity||oldMax<0||newMax<0)
     throw Error('QUOTA_INVALID');
   if(oldMax!==newMax)changed=true;
   if(newMax<oldMax&&used>newMax)reductions.push({resource:name,used,target:newMax});
 }
 return {timing:reductions.length?'blocked':changed?'next_cycle':'unchanged',reductions};
}

export type TransitionProof=Readonly<{
  kind:'none'|'provider_verified'|'cancel_confirmed'|'administrative_action';
  evidence?:VerifiedPaymentEvidence;
  actorAuthorized?:boolean;
}>;
/** Contract, finance, administrative suspension, and renewal flags are separate dimensions. */
export function validateTransition(from:ContractSnapshot['status'],to:ContractSnapshot['status'],proof:TransitionProof):void {
 if(from===to)return;
 const allowed:Record<ContractSnapshot['status'],readonly ContractSnapshot['status'][]>= {
   pending:['active','late','canceled'],active:['late','suspended','canceled'],
   late:['active','suspended','canceled'],suspended:['active','canceled'],canceled:[]};
 if(!allowed[from].includes(to))throw Error('CONTRACT_TRANSITION_INVALID');
 if(to==='active'&&proof.kind!=='provider_verified'&&proof.kind!=='administrative_action')throw Error('PAYMENT_PROOF_REQUIRED');
 if(to==='active'&&proof.kind==='provider_verified'&&(!proof.evidence||proof.evidence.verifiedBy!=='asaas_adapter'||
    !['confirmed','partially_refunded'].includes(proof.evidence.state)))throw Error('FINANCIAL_EVIDENCE_REQUIRED');
 if(to==='active'&&proof.kind==='administrative_action'&&proof.actorAuthorized!==true)throw Error('ADMIN_PROOF_REQUIRED');
 if(to==='canceled'&&proof.kind!=='cancel_confirmed')throw Error('CANCEL_PROOF_REQUIRED');
 if(to==='suspended'&&proof.kind!=='administrative_action'&&proof.kind!=='provider_verified')throw Error('SUSPENSION_PROOF_REQUIRED');
 if(to==='suspended'&&proof.kind==='administrative_action'&&proof.actorAuthorized!==true)throw Error('ADMIN_PROOF_REQUIRED');
}
