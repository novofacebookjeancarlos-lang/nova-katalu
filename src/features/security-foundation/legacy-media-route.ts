import {legacyMediaKey} from "./media-read-policy.ts";
import {mediaResponseHeaders} from "./media-cache-policy.ts";

// Public compatibility never forwards cookies, bearer, session or other credentials.
const revalidationHeaders=["cache-control","pragma","range","if-none-match","if-modified-since","if-match","if-unmodified-since","if-range"] as const;
function publicReadHeaders(request:Request){
 const headers=new Headers();
 for(const name of revalidationHeaders){const value=request.headers.get(name);if(value!==null)headers.set(name,value);}
 // HEAD is authorized live, never filled from an old GET cache entry.
 if(request.method==="HEAD")headers.set("cache-control","no-cache, no-store");
 return headers;
}
export async function legacyMediaResponse(request:Request,read:(request:Request)=>Promise<Response>):Promise<Response|undefined>{
 const url=new URL(request.url);
 if(url.hostname!=="img.kataluu.com.br")return undefined;
 const deny=()=>new Response(null,{status:404,headers:mediaResponseHeaders()});
 if(request.method!=="GET"&&request.method!=="HEAD")return deny();
 const key=legacyMediaKey(url.href);
 if(!key)return deny();
 const internal=new URL("/api/media",url);
 internal.searchParams.set("key",key);
 // The reader currently returns a complete 200, not 206/304. Conditional
 // and Range headers request live authorization; no partial response is promised.
 const response=await read(new Request(internal,{method:"GET",headers:publicReadHeaders(request)}));
 if(response.status!==200){await response.body?.cancel();return new Response(null,{status:response.status===503?503:404,headers:mediaResponseHeaders()});}
 if(request.method==="HEAD"){await response.body?.cancel();return new Response(null,{status:200,headers:response.headers});}
 return response;
}
