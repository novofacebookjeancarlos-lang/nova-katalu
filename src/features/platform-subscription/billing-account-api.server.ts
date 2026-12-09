import { blingSyncJob } from "../erp-export/bling-sync.server";
import {accessToken,blingAccount,blingCallback} from "../erp-export/bling-api.server";
import {accountantAccount,accountantDownload,accountantJob} from "../erp-export/accountant.server";
import {erpExport} from "../erp-export/export-api.server";
import {googleFeedAccount,googleFeedJob} from "../google-feed/feed-api.server";
import { domainAccount } from "../custom-domain/domain-api.server";
import { publicBillingPlans, readBillingAccount } from "./billing-account-read.server";

import {featureStandbyResponse,isBillingAccountInScope} from "../../lib/product-scope.ts";

const invalidQuery=()=>Response.json({message:"Consulta ou operação inválida."},{status:400,headers:{"Cache-Control":"no-store"}});
export function billingAccountPost(request: Request) {
  const p=new URL(request.url).searchParams;
  if(!isBillingAccountInScope(p))return featureStandbyResponse();
  return p.get("bling_sync_job")==="1"?blingSyncJob(request,accessToken):p.get("bling")==="1"?blingAccount(request):p.get("accountant_job")==="1"?accountantJob(request):p.get("accountant")==="1"?accountantAccount(request):p.get("erp_export")==="1"?erpExport(request):p.get("google_feed_job")==="1"?googleFeedJob(request):p.get("google_feed")==="1"?googleFeedAccount(request):p.get("domain")==="1"?domainAccount(request):invalidQuery();
}

export async function billingAccountGet(request: Request) {
  const params = new URL(request.url).searchParams;
  if(!isBillingAccountInScope(params))return featureStandbyResponse();
  const allowed=new Set(["bling_callback","bling","accountant_report","accountant","google_feed","domain","plans","canonical","payment","invoice"]);
  if([...params.keys()].some(key=>!allowed.has(key)))return invalidQuery();

    if (params.get("bling_callback")==="1") return blingCallback(request);
    if (params.get("bling")==="1") return blingAccount(request);
    if (params.has("accountant_report")) return accountantDownload(request);
    if (params.get("accountant")==="1") return accountantAccount(request);
    if (params.get("google_feed")==="1") return googleFeedAccount(request);
    if (params.get("domain") === "1") return domainAccount(request);
    if (params.get("plans") === "1") return publicBillingPlans();
  return readBillingAccount(request);
}
