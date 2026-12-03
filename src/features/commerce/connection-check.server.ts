import {getMerchantProviderToken} from "./provider-token.server";
import {providerEnvironment,providerConfig} from "./oauth-providers.server";
import type {CommerceProvider} from "./oauth-crypto.server";
export async function verifyConnection(storeId:string,provider:CommerceProvider,expectedId:string){
 const environment=providerEnvironment(provider);
 providerConfig(provider);
 if(!expectedId)throw new Error("Conta não identificada.");
 const token=await getMerchantProviderToken(storeId,provider);
 const origin=provider==="mercadopago"?"https://api.mercadopago.com":environment==="production"?"https://melhorenvio.com.br":"https://sandbox.melhorenvio.com.br";
 const path=provider==="mercadopago"?"/users/me":"/api/v2/me";
 const contact=process.env.ME_USER_AGENT;
 if(provider==="melhorenvio"&&(!contact||!contact.includes("@")))throw new Error("Contato técnico indisponível.");
 const response=await fetch(origin+path,{redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token,Accept:"application/json",...(provider==="melhorenvio"?{"User-Agent":contact!}:{})}});
 if(!response.ok)throw new Error("Não foi possível confirmar a conexão.");
 const profile=await response.json();
 if(String(profile?.id??"")!==expectedId)throw new Error("A conta conectada é diferente da conta autorizada.");
 return {environment,checkedAt:new Date().toISOString()};
}
