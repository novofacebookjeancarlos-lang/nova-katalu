/** Shared execution mechanics only. No economic decisions, provider or storage ownership. */
export type EventIdentity = {provider:string;accountId:string;environment:string;eventId:string;resourceId:string};
export type Lease = {jobId:string;token:string;attempt:number};
export type JobDisposition = "applied"|"review"|"lease_lost";
export interface DurableInbox<T> {accept(event:EventIdentity, envelope:T):Promise<void>}
export interface FencedProcessor<T> {apply(lease:Lease, observation:T):Promise<JobDisposition>}
export interface AuditedReplay {request(jobId:string,actorId:string,reasonCode:string,operationId:string):Promise<string>}
export function boundedInteger(value:unknown,fallback:number,min:number,max:number):number {
  const n=typeof value==="string"&&/^\d+$/.test(value)?Number(value):typeof value==="number"?value:NaN;
  return Number.isSafeInteger(n)&&n>=min&&n<=max?n:fallback;
}
/** No new work after the deadline; in-flight work owns its lease and must fence writes. */
export async function runBoundedWorkers(config:{concurrency:number;maxJobs:number;budgetMs:number},
 step:()=>Promise<"done"|"failed"|"empty">, now=()=>Date.now()){
  const start=now();let reserved=0,done=0,failed=0,empty=0;
  const workers=Array.from({length:boundedInteger(config.concurrency,1,1,8)},async()=>{
    while(now()-start<config.budgetMs&&reserved<config.maxJobs){
      reserved++;
      let result:"done"|"failed"|"empty";
      try{result=await step();}catch{result="failed";}
      if(result==="empty"){empty++;return;}
      if(result==="done")done++;else failed++;
    }
  });
  await Promise.all(workers);
  return {done,failed,empty,claimed:done+failed,elapsedMs:now()-start};
}
