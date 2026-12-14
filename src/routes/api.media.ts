import { createFileRoute } from "@tanstack/react-router";
import {deleteProducts} from "../features/commerce/product-delete.server.ts";
import { getMedia, postMedia } from "../features/commerce/media-service.server";
import {stageImportImage,promoteImportImage,cancelImportImages,cleanupImportImages}
 from "../features/commerce/media-temporary.server.ts";

function mediaPost(request:Request){
 const url=new URL(request.url);
 const actions=["import_stage","import_promote","import_cancel","temp_cleanup","delete_products"]
  .filter(action=>url.searchParams.get(action)==="1");
 if(actions.length>1)return Response.json({code:"MEDIA_ACTION_INVALID",message:"Operação de mídia inválida."},{status:400});
 switch(actions[0]){
  case "delete_products":return deleteProducts(request);
  case "import_stage":return stageImportImage(request);
  case "import_promote":return promoteImportImage(request);
  case "import_cancel":return cancelImportImages(request);
  case "temp_cleanup":return cleanupImportImages(request);
  default:return postMedia(request);
 }
}
export const Route = createFileRoute("/api/media")({
  server:{handlers:{
    GET:({request})=>getMedia(request),
    POST:({request})=>mediaPost(request),
  }},
});
