import {publicDb} from "../../lib/supabase";
const reasonCodes=["PROVIDER_CORRECTED","IDENTITY_VERIFIED","INCIDENT_RECOVERY"] as const;
export type ReplayReason=typeof reasonCodes[number];
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function scoped(token:string){
 if(!token||token.length>12000)throw Error("CONTROL_AUTH_REQUIRED");
 const db=publicDb(token);if(!db)throw Error("CONTROL_UNAVAILABLE");
 return db;
}
export async function billingQueueHealth(token:string){
 const {data,error}=await scoped(token).rpc("billing_queue_health");
 if(error||!Array.isArray(data))throw Error("CONTROL_BILLING_UNAVAILABLE");
 return data;
}
export async function replayBillingObservation(token:string,jobId:string,operationId:string,reason:ReplayReason){
 if(!/^[1-9][0-9]{0,18}$/.test(jobId)||!uuid.test(operationId)||!reasonCodes.includes(reason))throw Error("REPLAY_INVALID");
 const {data,error}=await scoped(token).rpc("billing_request_replay",{p_job:jobId,p_operation:operationId,p_reason:reason});
 if(error||typeof data!=="string")throw Error("REPLAY_UNAVAILABLE");
 return data;
}

export async function billingFinanceOverview(token:string){
 const {data,error}=await scoped(token).rpc("billing_finance_overview_v3");
 if(error||!data||typeof data!=="object"||Array.isArray(data))throw Error("CONTROL_BILLING_UNAVAILABLE");
 return data;
}

export async function billingCanonicalInvoices(token:string,store:string|null,limit=30,offset=0){
 if((store!==null&&!uuid.test(store))||!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(offset)||offset<0||offset>100000)throw Error("CONTROL_BILLING_PAGE_INVALID");
 const {data,error}=await scoped(token).rpc("billing_canonical_invoices",{p_store:store,p_limit:limit,p_offset:offset});
 if(error||!Array.isArray(data))throw Error("CONTROL_BILLING_UNAVAILABLE");
 return data;
}
