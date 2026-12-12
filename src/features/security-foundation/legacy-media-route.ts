import {legacyMediaKey} from "./media-read-policy.ts";
import {mediaResponseHeaders} from "./media-cache-policy.ts";
export async function legacyMediaResponse(request:Request,read:(request:Request)=>Promise<Response>):Promise<Response|undefined>{
 const url=new URL(request.url);
 if(url.hostname!=="img.kataluu.com.br")return undefined;
 const deny=()=>new Response(null,{status:404,headers:mediaResponseHeaders()});
 if(request.method!=="GET"&&request.method!=="HEAD")return deny();
 const key=legacyMediaKey(url.href);
 if(!key)return deny();
 const internal=new URL("/api/media",url);
 internal.searchParams.set("key",key);
 // Public compatibility only: never propagate bearer, cookies, host redirects, or raw bucket credentials.
 const response=await read(new Request(internal,{method:"GET"}));
 if(response.status!==200){await response.body?.cancel();return new Response(null,{status:response.status===503?503:404,headers:mediaResponseHeaders()});}
 if(request.method==="HEAD"){await response.body?.cancel();return new Response(null,{status:200,headers:response.headers});}
 return response;
}
