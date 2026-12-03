import {createFileRoute} from "@tanstack/react-router";
import {bulkPost,bulkPreview,bulkJob} from "../features/bulk-ai/bulk-api.server";
import {aiPost,aiGet} from "../features/merchant-ai/service.server";
export const Route=createFileRoute("/api/ai")({server:{handlers:{POST:({request})=>{const q=new URL(request.url).searchParams;return q.get("bulk_job")==="1"?bulkJob(request):q.get("bulk")==="1"?bulkPost(request):aiPost(request);},GET:({request})=>new URL(request.url).searchParams.get("bulk")==="1"?bulkPreview(request):aiGet(request)}}});
