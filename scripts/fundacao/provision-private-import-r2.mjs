import {privateImportBucket} from "./configure-production-worker.mjs";

/** Idempotent R2 provisioning; fail closed rather than deploying a broken importer. */
export async function ensurePrivateImportBucket(account,token,fetchFn=fetch){
 if(!/^[0-9a-f]{32}$/i.test(account||"")||!token)
  throw Error("R2_TEMP_PROVISION_CREDENTIALS_MISSING");
 const base="https://api.cloudflare.com/client/v4/accounts/"+account+"/r2/buckets";
 const headers={Authorization:"Bearer "+token,Accept:"application/json"};
 const check=async()=>{
  const result=await fetchFn(base+"/"+privateImportBucket,{headers,signal:AbortSignal.timeout(15000)});
  const body=await result.json().catch(()=>null);
  if(result.status===404)return false;
  if(!result.ok||!body?.success||body.result?.name!==privateImportBucket)
   throw Error("R2_TEMP_LOOKUP_FAILED_HTTP_"+result.status);
  return true;
 };
 if(await check())return "existing";
 const result=await fetchFn(base,{method:"POST",
  headers:{...headers,"Content-Type":"application/json"},
  body:JSON.stringify({name:privateImportBucket}),signal:AbortSignal.timeout(20000)});
 const body=await result.json().catch(()=>null);
 if(!result.ok||!body?.success)
  throw Error("R2_TEMP_CREATE_FAILED_HTTP_"+result.status+" (Cloudflare token requires Workers R2 Storage Write)");
 if(!await check())throw Error("R2_TEMP_MISSING_AFTER_CREATE");
 return "created";
}
if(process.argv[1]?.endsWith("/provision-private-import-r2.mjs")){
 const status=await ensurePrivateImportBucket(process.env.CLOUDFLARE_ACCOUNT_ID,process.env.CLOUDFLARE_API_TOKEN);
 console.log("Private import R2 bucket:",privateImportBucket,"status:",status);
}
