import { blingSyncJob } from "../erp-export/bling-sync.server";
import {accessToken,blingAccount,blingCallback} from "../erp-export/bling-api.server";
import {accountantAccount,accountantDownload,accountantJob} from "../erp-export/accountant.server";
import {erpExport} from "../erp-export/export-api.server";
import {googleFeedAccount,googleFeedJob} from "../google-feed/feed-api.server";
import { domainAccount } from "../custom-domain/domain-api.server";
import { publicBillingPlans, readBillingAccount } from "./billing-account-read.server";

const commercialGone=()=>Response.json({message:"A contratação por assinatura independente e a precificação local foram encerradas. Utilize /api/commercial."},{status:410,headers:{"Cache-Control":"no-store"}});
export function billingAccountPost(request: Request) {
  const p=new URL(request.url).searchParams;return p.get("bling_sync_job")==="1"?blingSyncJob(request,accessToken):p.get("bling")==="1"?blingAccount(request):p.get("accountant_job")==="1"?accountantJob(request):p.get("accountant")==="1"?accountantAccount(request):p.get("erp_export")==="1"?erpExport(request):p.get("google_feed_job")==="1"?googleFeedJob(request):p.get("google_feed")==="1"?googleFeedAccount(request):p.get("domain")==="1"?domainAccount(request):commercialGone();
}

export async function billingAccountGet(request: Request) {
  const params = new URL(request.url).searchParams;

    if (params.get("bling_callback")==="1") return blingCallback(request);
    if (params.get("bling")==="1") return blingAccount(request);
    if (params.has("accountant_report")) return accountantDownload(request);
    if (params.get("accountant")==="1") return accountantAccount(request);
    if (params.get("google_feed")==="1") return googleFeedAccount(request);
    if (params.get("domain") === "1") return domainAccount(request);
    if (params.get("upgrades") === "1") return commercialGone();
    if (params.has("personalizedQuote")) return commercialGone();
    if (params.get("plans") === "1") return publicBillingPlans();
  return readBillingAccount(request);
}
