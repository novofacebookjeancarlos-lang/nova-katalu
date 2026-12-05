import {createContext,useContext,useEffect,useState,type ReactNode,type ImgHTMLAttributes} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {privatePreviewPath,publicMediaPath} from "./private-preview-path";
const PreviewContext=createContext<{shop:string;token:string|null}|null>(null);
export function PrivatePreviewProvider({db,shop,children}:{db:SupabaseClient;shop:string;children:ReactNode}){
 const [session,setSession]=useState<{db:SupabaseClient;token:string|null}>();
 useEffect(()=>{
  let active=true,changed=false;
  const update=(token:string|null)=>{if(active)setSession({db,token});};
  const listener=db.auth.onAuthStateChange((_event,value)=>{changed=true;update(value?.access_token??null);});
  void db.auth.getSession().then(({data})=>{if(!changed)update(data.session?.access_token??null);}).catch(()=>{if(!changed)update(null);});
  return ()=>{active=false;listener.data.subscription.unsubscribe();};
 },[db]);
 return <PreviewContext.Provider value={{shop,token:session?.db===db?session.token:null}}>{children}</PreviewContext.Provider>;
}
// Bound authenticated preview concurrency without sharing private bytes or tokens.
let activePreviews=0;
const pendingPreviews:(()=>void)[]=[];
async function withPreviewSlot<T>(signal:AbortSignal,work:()=>Promise<T>):Promise<T>{
 if(activePreviews>=6)await new Promise<void>(resolve=>pendingPreviews.push(resolve));
 if(signal.aborted){pendingPreviews.shift()?.();throw new Error("preview aborted");}
 activePreviews++;
 try{return await work();}finally{activePreviews--;pendingPreviews.shift()?.();}
}
async function fetchPreview(path:string,token:string,signal:AbortSignal):Promise<Blob|null>{
 let response=await withPreviewSlot(signal,()=>fetch(path,{headers:{Authorization:"Bearer "+token},credentials:"same-origin",redirect:"error",cache:"no-store",signal}));
 if(response.status===429||response.status>=500){
  await response.body?.cancel();
  await new Promise(resolve=>setTimeout(resolve,350));
  if(signal.aborted)return null;
  response=await withPreviewSlot(signal,()=>fetch(path,{headers:{Authorization:"Bearer "+token},credentials:"same-origin",redirect:"error",cache:"no-store",signal}));
 }
 if(!response.ok||!/^image\/(jpeg|png|webp|avif)$/i.test(response.headers.get("content-type")??""))return null;
 const blob=await response.blob();
 return signal.aborted||blob.size>5*1024*1024?null:blob;
}
export function usePrivatePreviewState(src:string|undefined|null):{url?:string;state:"loading"|"ready"|"failed"}{
 const context=useContext(PreviewContext),token=context?.token,shop=context?.shop;
 const path=src&&shop?privatePreviewPath(src,shop):null;
 const [resolved,setResolved]=useState<{shop:string;path:string;token:string;url?:string;failed?:boolean}>();
 useEffect(()=>{
  if(!path||!token||!shop)return;
  const controller=new AbortController();let objectUrl:string|undefined;
  void fetchPreview(path,token,controller.signal).then(blob=>{
    if(controller.signal.aborted)return;
    if(!blob){setResolved({shop,path,token,failed:true});return;}
    objectUrl=URL.createObjectURL(blob);
    setResolved({shop,path,token,url:objectUrl});
  }).catch(()=>{if(!controller.signal.aborted)setResolved({shop,path,token,failed:true});});
  return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[token,shop,path]);
 if(!path)return src?{url:publicMediaPath(src),state:"ready"}:{state:"failed"};
 if(resolved&&resolved.shop===shop&&resolved.path===path&&resolved.token===token)return resolved.failed?{state:"failed"}:{url:resolved.url,state:"ready"};
 return {state:"loading"};
}
export function usePrivatePreviewSrc(src:string|undefined|null):string|undefined{return usePrivatePreviewState(src).url;}
export function PreviewImage({src,alt="",onError,...props}:ImgHTMLAttributes<HTMLImageElement>){
 const display=usePrivatePreviewState(src);
 const [failed,setFailed]=useState<string>();
 if(display.state==="failed"||failed===display.url&&!!failed)return alt?<span role="img" aria-label={alt}>{alt}</span>:null;
 if(!display.url)return null;
 return <img {...props} alt={alt} src={display.url} onError={event=>{setFailed(display.url);onError?.(event);}}/>;
}
