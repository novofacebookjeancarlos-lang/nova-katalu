import {createFileRoute} from "@tanstack/react-router";
import {bulkPost,bulkPreview,bulkJob} from "../features/bulk-ai/bulk-api.server";
import {aiPost,aiGet} from "../features/merchant-ai/service.server";
import {featureStandbyResponse,isFeatureVisible} from "../lib/product-scope.ts";
export const Route=createFileRoute("/api/ai")({server:{handlers:{POST:({request})=>{if(!isFeatureVisible("ai"))return featureStandbyResponse();const q=new URL(request.url).searchParams;return q.get("bulk_job")==="1"?bulkJob(request):q.get("bulk")==="1"?bulkPost(request):aiPost(request);},GET:({request})=>!isFeatureVisible("ai")?featureStandbyResponse():new URL(request.url).searchParams.get("bulk")==="1"?bulkPreview(request):aiGet(request)}}});
