import {createFileRoute} from "@tanstack/react-router";
import {mobileImportStatus,mobileImportPost} from "../features/commerce/mobile-import-api.server.ts";
export const Route=createFileRoute("/api/catalog-import-mobile")({
 server:{handlers:{
  GET:({request})=>mobileImportStatus(request),
  POST:({request})=>mobileImportPost(request),
 }},
});
