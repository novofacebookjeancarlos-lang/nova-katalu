import {createHmac} from "node:crypto";

/** Pure v202309+ API-request signer. Source: Sign your API request, 07 Dec 2026.
 * Query values must be the exact unencoded textual values to transmit.
 * Body is the exact transmitted bytes; null for absent/multipart body.
 * Never use for webhook authentication (separate unverified contract).
 */
export function signTikTokRequest(key:string,path:string,query:Readonly<Record<string,string>>,body:Uint8Array|null):string{
  if(!key||!/^\/[A-Za-z0-9_/-]+$/.test(path))throw new Error("INVALID_SIGNING_INPUT");
  const names=Object.keys(query).filter(name=>name!=="sign"&&name!=="access_token").sort();
  if(names.some(name=>! /^[A-Za-z0-9_]+$/.test(name)||typeof query[name]!=="string"))
    throw new Error("INVALID_SIGNING_INPUT");
  const hmac=createHmac("sha256",key);
  hmac.update(key+path+names.map(name=>name+query[name]).join(""));
  if(body!==null)hmac.update(body);
  return hmac.update(key).digest("hex");
}
