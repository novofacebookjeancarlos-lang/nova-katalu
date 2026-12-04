import {readBoundedJson} from "../../lib/bounded-json.server.ts";
import {commerceProviders,type CommerceProvider} from "./oauth-crypto.server.ts";
export async function integrationInput(request:Request):Promise<{provider:CommerceProvider;storeId:string;action?: "check"}|null>{
 try{
  const body=await readBoundedJson(request,4096);
  if(!body||typeof body!=="object"||Array.isArray(body))return null;
  const b=body as Record<string,unknown>;
  if(typeof b.provider!=="string"||!commerceProviders.includes(b.provider as CommerceProvider)||typeof b.storeId!=="string"||
     !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(b.storeId)||(b.action!==undefined&&b.action!=="check"))return null;
  return {provider:b.provider as CommerceProvider,storeId:b.storeId,action:b.action as "check"|undefined};
 }catch{return null;}
}
