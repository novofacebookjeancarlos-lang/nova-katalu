import { AwsClient } from "aws4fetch";

/** Runtime R2 text bindings can be read from cloudflare:workers.env even when
 * process.env was not populated by the Worker's compatibility date. */
export type R2Credentials = {
  R2_ACCOUNT_ID?: string; R2_BUCKET_NAME?: string; R2_TEMP_BUCKET_NAME?: string;
  R2_ACCESS_KEY_ID?: string; R2_SECRET_ACCESS_KEY?: string;
};

export function mediaBucketList() {
  const {R2_ACCOUNT_ID,R2_BUCKET_NAME,R2_ACCESS_KEY_ID,R2_SECRET_ACCESS_KEY}=process.env;
  if(!R2_ACCOUNT_ID||!R2_BUCKET_NAME||!R2_ACCESS_KEY_ID||!R2_SECRET_ACCESS_KEY)return;
  const client=new AwsClient({accessKeyId:R2_ACCESS_KEY_ID,secretAccessKey:R2_SECRET_ACCESS_KEY,service:"s3",region:"auto"});
  const base=`https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${encodeURIComponent(R2_BUCKET_NAME)}`;
  return (params:URLSearchParams)=>client.fetch(base+"?"+params.toString(),{method:"GET",signal:AbortSignal.timeout(10000)});
}

export function mediaStore(bindings: R2Credentials = process.env) {
  const { R2_ACCOUNT_ID, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = bindings;
  if (!R2_ACCOUNT_ID || !R2_BUCKET_NAME || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) return;
  const client = new AwsClient({
    accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY, service: "s3", region: "auto",
  });
  const base = `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${encodeURIComponent(R2_BUCKET_NAME)}`;
  return (key: string, init?: RequestInit) => client.fetch(`${base}/${key}`, init);
}

/**
 * Private, physically separate R2 bucket for import intermediates.
 * Never default to the definitive bucket when the temporary bucket is absent,
 * equal to it, or the credentials are incomplete. Eviction MUST use only this.
 */
export function mediaTemporaryStore(bindings: R2Credentials = process.env) {
  const {R2_ACCOUNT_ID,R2_BUCKET_NAME,R2_TEMP_BUCKET_NAME,R2_ACCESS_KEY_ID,R2_SECRET_ACCESS_KEY}=bindings;
  if(!R2_ACCOUNT_ID||!R2_BUCKET_NAME||!R2_TEMP_BUCKET_NAME||
      R2_TEMP_BUCKET_NAME===R2_BUCKET_NAME||!R2_ACCESS_KEY_ID||!R2_SECRET_ACCESS_KEY)return;
  const client=new AwsClient({accessKeyId:R2_ACCESS_KEY_ID,secretAccessKey:R2_SECRET_ACCESS_KEY,service:"s3",region:"auto"});
  const base=`https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${encodeURIComponent(R2_TEMP_BUCKET_NAME)}`;
  return (key:string,init?:RequestInit)=>client.fetch(base+"/"+key,init);
}
