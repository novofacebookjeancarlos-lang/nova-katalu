const operations = ["http","auth","webhook","reconciliation","sync","api_limit","database","r2","security","queue","backup"] as const;
const outcomes = ["ok","denied","failed","limited","pending","overdue"] as const;
const codes = ["none","invalid_request","not_authorized","timeout","provider_failure","db_failure","storage_failure","rate_limit","integrity","stale"] as const;
type Operation = typeof operations[number];
type Outcome = typeof outcomes[number];
type Code = typeof codes[number];
export type SafeEvent = Readonly<{operation:Operation;outcome:Outcome;code:Code;status?:number;durationMs?:number}>;
/** Do not pass request bodies, identities, headers or error.message to this interface. */
export function safeEvent(input: Record<string,unknown>): SafeEvent | null {
 const {operation,outcome,code,status,durationMs}=input;
 if(!operations.includes(operation as Operation)||!outcomes.includes(outcome as Outcome)||!codes.includes(code as Code))return null;
 const event: {operation:Operation;outcome:Outcome;code:Code;status?:number;durationMs?:number}={operation:operation as Operation,outcome:outcome as Outcome,code:code as Code};
 if(typeof status==="number"&&Number.isInteger(status)&&status>=100&&status<=599)event.status=status;
 if(typeof durationMs==="number"&&Number.isFinite(durationMs)&&durationMs>=0&&durationMs<=3600000)event.durationMs=Math.round(durationMs);
 return event;
}
