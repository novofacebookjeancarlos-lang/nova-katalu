import {createContext,useContext,useEffect,useMemo,useRef,useState,type ReactNode,type ImgHTMLAttributes,type RefObject} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {privatePreviewPath,publicMediaPath} from "./private-preview-path";
import {PrivatePreviewPool} from "./private-preview-pool.ts";
const PreviewContext=createContext<{shop:string;token:string|null;pool:PrivatePreviewPool}|null>(null);
export function PrivatePreviewProvider({db,shop,children}:{db:SupabaseClient;shop:string;children:ReactNode}){
 const [session,setSession]=useState<{db:SupabaseClient;token:string|null}>();
 const pool=useMemo(()=>new PrivatePreviewPool(fetchPreview),[db,shop]);
 useEffect(()=>()=>pool.dispose(),[pool]);
 useEffect(()=>{
  let active=true,changed=false;
  const update=(token:string|null)=>{if(active)setSession({db,token});};
  const listener=db.auth.onAuthStateChange((_event,value)=>{changed=true;update(value?.access_token??null);});
  void db.auth.getSession().then(({data})=>{if(!changed)update(data.session?.access_token??null);}).catch(()=>{if(!changed)update(null);});
  return ()=>{active=false;listener.data.subscription.unsubscribe();};
 },[db]);
 return <PreviewContext.Provider value={{shop,token:session?.db===db?session.token:null,pool}}>{children}</PreviewContext.Provider>;
}
async function fetchPreview(path:string,token:string,signal:AbortSignal):Promise<Blob|null>{
 for(let attempt=0;attempt<2;attempt++){
  const response=await fetch(path,{headers:{Authorization:"Bearer "+token},credentials:"same-origin",redirect:"error",cache:"no-store",signal});
  if((response.status===429||response.status>=500)&&attempt===0){await response.body?.cancel();await new Promise(resolve=>setTimeout(resolve,350));if(signal.aborted)return null;continue;}
  if(!response.ok||!/^image\/(jpeg|png|webp|avif)$/i.test(response.headers.get("content-type")??"")||
   Number(response.headers.get("content-length"))>5*1024*1024){await response.body?.cancel();return null;}
  const blob=await response.blob();return signal.aborted||blob.size>5*1024*1024?null:blob;
 }
 return null;
}
/** Native img lazy loading cannot delay the authenticated blob fetch. Observe
 * the existing parent of a hidden marker instead; no new visible wrapper. */
function usePreviewViewport(lazy:boolean){
 const anchor=useRef<HTMLSpanElement>(null);
 const [near,setNear]=useState(false);
 useEffect(()=>{
  if(!lazy||near)return;
  const parent=anchor.current?.parentElement;
  if(!parent||typeof IntersectionObserver==="undefined"){setNear(true);return;}
  // A CSS-hidden device banner has no client rect: wait until it is shown.
  if(parent.getClientRects().length>0&&!parent.getBoundingClientRect().height){setNear(true);return;}
  const observer=new IntersectionObserver(entries=>{
   if(entries.some(entry=>entry.isIntersecting)){setNear(true);observer.disconnect();}
  },{rootMargin:"200px"});
  observer.observe(parent);
  return ()=>observer.disconnect();
 },[lazy,near]);
 return {enabled:!lazy||near,anchor:lazy&&!near?anchor:undefined};
}
type PreviewState={url?:string;state:"loading"|"ready"|"failed";anchor?:RefObject<HTMLSpanElement|null>};
export function usePrivatePreviewState(src:string|undefined|null,lazy=false):PreviewState{
 const context=useContext(PreviewContext),token=context?.token,shop=context?.shop,pool=context?.pool;
 const path=src&&shop?privatePreviewPath(src,shop):null;
 const viewport=usePreviewViewport(lazy&&!!path);
 const [resolved,setResolved]=useState<{shop:string;path:string;token:string;pool:PrivatePreviewPool;url?:string;failed?:boolean}>();
 useEffect(()=>{
  if(!path||!token||!shop||!pool||!viewport.enabled)return;
  const controller=new AbortController();let objectUrl:string|undefined;
  const joined=pool.acquire(path,token);
  void joined.promise.then(blob=>{
   if(controller.signal.aborted)return;
   if(!blob){setResolved({shop,path,token,pool,failed:true});return;}
   objectUrl=URL.createObjectURL(blob);
   setResolved({shop,path,token,pool,url:objectUrl});
  }).catch(()=>{if(!controller.signal.aborted)setResolved({shop,path,token,pool,failed:true});});
  return ()=>{controller.abort();joined.release();if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[token,shop,path,pool,viewport.enabled]);
 if(!path)return src?{url:publicMediaPath(src),state:"ready"}:{state:"failed"};
 if(!viewport.enabled)return {state:"loading",anchor:viewport.anchor};
 if(resolved&&resolved.shop===shop&&resolved.path===path&&resolved.token===token&&resolved.pool===pool)return resolved.failed?{state:"failed"}:{url:resolved.url,state:"ready"};
 return {state:"loading"};
}
export function usePrivatePreviewSrc(src:string|undefined|null):string|undefined{return usePrivatePreviewState(src).url;}
export function PreviewImage({src,alt="",onError,loading,...props}:ImgHTMLAttributes<HTMLImageElement>){
 const display=usePrivatePreviewState(src,loading==="lazy");
 const [failed,setFailed]=useState<string>();
 if(display.state==="failed"||failed===display.url&&!!failed)return alt?<span role="img" aria-label={alt}>{alt}</span>:null;
 if(!display.url)return display.anchor?<span hidden ref={display.anchor}/>:null;
 return <img decoding="async" {...props} loading={loading} alt={alt} src={display.url} onError={event=>{setFailed(display.url);onError?.(event);}}/>;
}
