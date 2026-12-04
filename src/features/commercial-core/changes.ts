import type {ContractSnapshot} from "./contracts.ts";
import {assertCents} from "./offers.ts";

export type ChangeDecision = Readonly<{
  timing: "unchanged" | "after_payment" | "next_cycle" | "blocked";
  reductions: ReadonlyArray<{resource:string;used:number;target:number}>;
}>;
/** Commercial policy only. No provider update or early activation. */
export function assessChange(current: ContractSnapshot, target: Pick<ContractSnapshot,"serviceCode"|"contractedCents"|"limits">,
  usage: Readonly<Record<string,number>>): ChangeDecision {
  if (current.serviceCode!==target.serviceCode) throw Error("SERVICE_CHANGE_INVALID");
  assertCents(current.contractedCents);assertCents(target.contractedCents);
  if (current.status!=="active" && current.status!=="late")throw Error("CONTRACT_NOT_ACTIVE");
  const reductions:Array<{resource:string;used:number;target:number}>=[];
  let reduced=target.contractedCents<current.contractedCents;
  let increased=target.contractedCents>current.contractedCents;
  for (const name of new Set([...Object.keys(current.limits),...Object.keys(target.limits)])) {
    const before=current.limits[name]??0,after=target.limits[name]??0,used=usage[name]??0;
    if (![before,after,used].every(x=>Number.isSafeInteger(x) && x>=0)) throw Error("USAGE_INVALID");
    if (after<before){reduced=true;if(used>after)reductions.push({resource:name,used,target:after});}
    if (after>before)increased=true;
  }
  return {timing:reductions.length?"blocked":reduced?"next_cycle":increased?"after_payment":"unchanged",reductions};
}

export type TransitionProof = "none" | "provider_settled" | "provider_reconciled" | "cancel_confirmed";
const allowed:Record<ContractSnapshot["status"],readonly ContractSnapshot["status"][]>={
  pending:["active","late","canceled"],active:["late","suspended","canceled"],
  late:["active","suspended","canceled"],suspended:["active","canceled"],canceled:[]
};
/** This guards requests only; SQL/Roberto must verify actual provider evidence atomically. */
export function validateTransition(from:ContractSnapshot["status"],to:ContractSnapshot["status"],proof:TransitionProof):void {
  if (from===to)return;
  if (!allowed[from]?.includes(to))throw Error("CONTRACT_TRANSITION_INVALID");
  if (to==="active" && proof!=="provider_settled" && proof!=="provider_reconciled")
    throw Error("PAYMENT_PROOF_REQUIRED");
  if (to==="canceled" && proof!=="cancel_confirmed")throw Error("CANCEL_PROOF_REQUIRED");
}
/** Trial/courtesy/lifetime are entitlements, never paid invoices or monetary revenues. */
export function isRecognizedRevenue(source: "paid"|"trial"|"courtesy"|"pilot"|"legacy_lifetime"|"none") {
  return source==="paid";
}
