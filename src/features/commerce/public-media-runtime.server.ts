/** Phase 1: public authorization is independent of the rejected cache experiment.
 * No public cache read, write or HTTP cache admission exists in this branch. */
export function mediaFlags(indexed:unknown,cache:unknown){
 const useIndexed=indexed==="true",requested=cache==="true";
 return {indexed:useIndexed,cacheEnabled:false,invalid:requested,diagnostic:requested
  ?useIndexed?"PUBLIC_CACHE_AWAITING_AUDIT":"CACHE_REQUIRES_INDEXED":null};
}
let warned:string|null=null;
export async function publicMediaRuntime(){
 let env:Record<string,unknown>={};
 try{env=(await import("cloudflare:workers")).env;}catch{}
 const flags=mediaFlags(env.KATALU_PUBLIC_MEDIA_INDEXED_ENABLED??process.env.KATALU_PUBLIC_MEDIA_INDEXED_ENABLED,
  env.KATALU_PUBLIC_MEDIA_CACHE_ENABLED??process.env.KATALU_PUBLIC_MEDIA_CACHE_ENABLED);
 if(flags.diagnostic&&warned!==flags.diagnostic){
  warned=flags.diagnostic;
  console.warn(JSON.stringify({event:"media_configuration",code:flags.diagnostic}));
 }
 return {indexed:flags.indexed};
}
