import {MarketplaceFault} from "./contract.ts";
export const invalid=()=>new MarketplaceFault("INVALID_PROVIDER_DATA");
export const identityMismatch=()=>new MarketplaceFault("IDENTITY_MISMATCH");
export function record(value:unknown):Record<string,unknown>{
  if(!value||typeof value!=="object"||Array.isArray(value))throw invalid();
  return value as Record<string,unknown>;
}
export function textField(value:unknown,max=4096):string{
  if(typeof value!=="string"||!value.length||value.length>max||/[\u0000-\u001f\u007f]/.test(value))throw invalid();
  return value;
}
/** IDs returned as unsafe JS numbers cannot be recovered. Reject rather than silently round. */
export function decimalId(value:unknown):string{
  const id=typeof value==="number"&&Number.isSafeInteger(value)?String(value):value;
  if(typeof id!=="string"||!/^[1-9][0-9]{0,19}$/.test(id))throw invalid();
  return id;
}
export function integer(value:unknown,min:number,max:number):number{
  if(typeof value!=="number"||!Number.isSafeInteger(value)||value<min||value>max)throw invalid();
  return value;
}
export function cents(value:unknown):number{
  if(typeof value!=="string"&&typeof value!=="number")throw invalid();
  const str=String(value);
  if(!/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(str))throw invalid();
  const [whole,fraction=""]=str.split(".");
  return Number(whole)*100+Number(fraction.padEnd(2,"0"));
}
export function tokenPair(value:unknown,ttl:unknown){
  const data=record(value);
  return {access_token:textField(data.access_token),refresh_token:textField(data.refresh_token),
    expires_in:integer(ttl,1,315360000)};
}
export function stateValue(value:unknown):string{
  const state=textField(value,128);
  if(!/^[A-Za-z0-9_-]{43,128}$/.test(state))throw invalid();
  return state;
}
export function bearer(access:string){return {Authorization:"Bearer "+textField(access),Accept:"application/json"};}
/** Bound all response bytes, never expose provider errors/URLs or follow redirects.
 * Fetch is supplied by the caller; no ambient network or retries in the protocol layer. */
export async function providerJson(request:Request,send:(request:Request)=>Promise<Response>,write=false):Promise<unknown>{
  let response:Response;
  try{response=await send(request);}catch{throw new MarketplaceFault(write?"AMBIGUOUS_WRITE":"TRANSIENT_READ");}
  if(response.status===429)throw new MarketplaceFault("RATE_LIMIT",60);
  if(response.status===401||response.status===403)throw new MarketplaceFault("AUTH_REQUIRED");
  if(!response.ok)throw new MarketplaceFault(write?"AMBIGUOUS_WRITE":"TRANSIENT_READ");
  const reader=response.body?.getReader();
  if(!reader)throw invalid();
  const decoder=new TextDecoder("utf-8",{fatal:true});
  let size=0,raw="";
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>1024*1024)throw invalid();
      raw+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(raw+decoder.decode());
  }catch{throw new MarketplaceFault(write?"AMBIGUOUS_WRITE":"INVALID_PROVIDER_DATA");}
  finally{await reader.cancel().catch(()=>{});}
}
