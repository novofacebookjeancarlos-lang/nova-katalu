import { AwsClient } from "aws4fetch";

export function mediaBucketList() {
  const {R2_ACCOUNT_ID,R2_BUCKET_NAME,R2_ACCESS_KEY_ID,R2_SECRET_ACCESS_KEY}=process.env;
  if(!R2_ACCOUNT_ID||!R2_BUCKET_NAME||!R2_ACCESS_KEY_ID||!R2_SECRET_ACCESS_KEY)return;
  const client=new AwsClient({accessKeyId:R2_ACCESS_KEY_ID,secretAccessKey:R2_SECRET_ACCESS_KEY,service:"s3",region:"auto"});
  const base=`https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${encodeURIComponent(R2_BUCKET_NAME)}`;
  return (params:URLSearchParams)=>client.fetch(base+"?"+params.toString(),{method:"GET",signal:AbortSignal.timeout(10000)});
}

export function mediaStore() {
  const { R2_ACCOUNT_ID, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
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
export function mediaTemporaryStore() {
  const {R2_ACCOUNT_ID,R2_BUCKET_NAME,R2_TEMP_BUCKET_NAME,R2_ACCESS_KEY_ID,R2_SECRET_ACCESS_KEY}=process.env;
  if(!R2_ACCOUNT_ID||!R2_BUCKET_NAME||!R2_TEMP_BUCKET_NAME||
      R2_TEMP_BUCKET_NAME===R2_BUCKET_NAME||!R2_ACCESS_KEY_ID||!R2_SECRET_ACCESS_KEY)return;
  const client=new AwsClient({accessKeyId:R2_ACCESS_KEY_ID,secretAccessKey:R2_SECRET_ACCESS_KEY,service:"s3",region:"auto"});
  const base=`https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${encodeURIComponent(R2_TEMP_BUCKET_NAME)}`;
  return (key:string,init?:RequestInit)=>client.fetch(base+"/"+key,init);
}
