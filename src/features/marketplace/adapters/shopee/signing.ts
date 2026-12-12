import {createHmac,timingSafeEqual} from "node:crypto";

/** Decimal strings preserve 64-bit provider identifiers without Number rounding. */
type RequestScope={kind:"public"}|{kind:"shop"|"merchant";access:string;id:string};
const decimal=(value:string)=>/^[1-9][0-9]{0,19}$/.test(value);

/** Pure Open API v2 signer; no request or credential storage. */
export function signShopeeRequest(key:string,partner:string,path:string,timestamp:string,scope:RequestScope):string{
  if(!key||!decimal(partner)||!decimal(timestamp)||!/^\/api\/v2\/[A-Za-z0-9_/-]+$/.test(path))
    throw new Error("INVALID_SIGNING_INPUT");
  if(scope.kind!=="public"&&(!scope.access||!decimal(scope.id)))throw new Error("INVALID_SIGNING_SCOPE");
  const suffix=scope.kind==="public"?"":scope.access+scope.id;
  return createHmac("sha256",key).update(partner+path+timestamp+suffix).digest("hex");
}

/** Source: Push Mechanism notifications. URL must come from fixed trusted
 * per-environment configuration, never from incoming request headers.
 * Caller still needs body bounds, event correlation, deduplication and durable ACK.
 */
export function verifyShopeePush(key:string,configuredUrl:string,rawBody:Uint8Array,authorization:string):boolean{
  if(!key||!/^[a-fA-F0-9]{64}$/.test(authorization))return false;
  try{
    const url=new URL(configuredUrl);
    if(url.protocol!=="https:"||url.username||url.password||url.hash)return false;
    const expected=createHmac("sha256",key).update(configuredUrl+"|").update(rawBody).digest();
    return timingSafeEqual(expected,Buffer.from(authorization,"hex"));
  }catch{return false;}
}
