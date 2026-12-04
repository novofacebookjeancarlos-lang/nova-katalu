export function controlReply(data:object,status=200){
 return Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
}
