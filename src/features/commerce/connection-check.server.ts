import {getMerchantProviderToken} from "./provider-token.server";
import {providerEnvironment,providerConfig,melhorEnvioAccountId} from "./oauth-providers.server";
import type {CommerceProvider} from "./oauth-crypto.server";
export async function verifyConnection(storeId:string,provider:CommerceProvider,expectedId:string){
 const environment=providerEnvironment(provider);
 providerConfig(provider);
 if(!expectedId)throw new Error("Conta não identificada.");
 const token=await getMerchantProviderToken(storeId,provider);
 let actualId:string;
 if(provider==="melhorenvio")actualId=await melhorEnvioAccountId(token);
 else {
  const response=await fetch("https://api.mercadopago.com/users/me",{redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token,Accept:"application/json"}});
  if(!response.ok)throw new Error("Não foi possível confirmar a conexão.");
  const profile=await response.json();actualId=String(profile?.id??"");
 }
 if(actualId!==expectedId)throw new Error("A conta conectada é diferente da conta autorizada.");
 return {environment,checkedAt:new Date().toISOString()};
}
