import {createFileRoute} from "@tanstack/react-router";
import {aiPost,aiGet} from "../features/merchant-ai/service.server";
export const Route=createFileRoute("/api/ai")({server:{handlers:{POST:({request})=>aiPost(request),GET:({request})=>aiGet(request)}}});
