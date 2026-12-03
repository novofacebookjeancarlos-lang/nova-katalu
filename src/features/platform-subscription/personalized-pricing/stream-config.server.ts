import {createStreamAdapter} from "./stream-adapter.server.ts";
import {asaasEnvironment} from "../../../lib/asaas.server.ts";

export function streamEnabled() {
  return process.env.ENABLE_PERSONALIZED_STREAM==="true" && asaasEnvironment()==="sandbox";
}
export function streamConfig() {
  if(!streamEnabled())throw Error("Vídeos indisponíveis.");
  const accountId=process.env.PERSONALIZED_STREAM_ACCOUNT_ID??"";
  const token=process.env.PERSONALIZED_STREAM_API_TOKEN??"";
  const host=process.env.PERSONALIZED_STREAM_CUSTOMER_HOST??"";
  if(!/^[a-f0-9]{32}$/i.test(accountId)||!token||!/^customer-[a-z0-9]+\.cloudflarestream\.com$/.test(host))
    throw Error("Stream não configurado.");
  return {accountId,token,host,enabled:true};
}
export function streamProvider(){return createStreamAdapter(streamConfig());}
