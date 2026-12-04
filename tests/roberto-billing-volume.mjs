import {runBoundedWorkers} from "../src/lib/durable-events.ts";
import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";
for(const size of [100,1000,10000]){
 const started=performance.now(),initial=Array.from({length:size},(_,i)=>({i,attempts:0}));
 let index=0,active=0,peak=0,requests=0,attemptFailures=0;const completed=new Set(),latencies=[];
 const queue=initial.slice(),percentile=(p)=>latencies[Math.min(latencies.length-1,Math.ceil(latencies.length*p)-1)];
 while(index<queue.length){
  await runBoundedWorkers({concurrency:8,maxJobs:100,budgetMs:60000},async()=>{
   if(index>=queue.length)return "empty";
   const job=queue[index++];job.attempts++;requests++;active++;peak=Math.max(peak,active);
   await new Promise(resolve=>setTimeout(resolve,1));active--;
   if(job.i%20===0&&job.attempts===1){attemptFailures++;queue.push(job);return "failed";}
   assert.equal(completed.has(job.i),false);completed.add(job.i);latencies.push(performance.now()-started);return "done";
  });
 }
 latencies.sort((a,b)=>a-b);const elapsed=performance.now()-started;
 assert.equal(completed.size,size);assert.equal(queue.length-index,0);
 console.log(JSON.stringify({events:size,completed:completed.size,backlog:queue.length-index,simulatedRequests:requests,firstAttemptFailures:attemptFailures,peakConcurrency:peak,elapsedMs:Math.round(elapsed),eventsPerSecond:Math.round(size*1000/elapsed),p95BatchLatencyMs:Math.round(percentile(.95)),p99BatchLatencyMs:Math.round(percentile(.99))}));
}
