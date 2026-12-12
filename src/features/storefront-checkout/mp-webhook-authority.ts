/** Durable schema must exist before accepting any merchant event. No legacy writer. */
export async function receiveWithInstalledInbox(
  db:{rpc:(name:string)=>PromiseLike<{data:unknown;error:unknown}>},
  enqueue:()=>Promise<Response>,
):Promise<Response>{
  try {
    const {data:marker,error}=await db.rpc("storefront_mp_schema_marker");
    if(error||marker!=="felipe-mp-durable-v3")
      return new Response(null,{status:503,headers:{"Cache-Control":"no-store"}});
    return await enqueue();
  }catch{return new Response(null,{status:503,headers:{"Cache-Control":"no-store"}});}
}
