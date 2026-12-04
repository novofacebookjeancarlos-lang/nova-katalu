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
async function fetchPreview(path:string,token:string,signal:AbortSignal):Promise<Blob|null>{
 const response=await fetch(path,{headers:{Authorization:"Bearer "+token},credentials:"same-origin",redirect:"error",cache:"no-store",signal});
 if(!response.ok||!/^image\/(jpeg|png|webp|avif)$/i.test(response.headers.get("content-type")??""))return null;
 const blob=await response.blob();
 return signal.aborted||blob.size>5*1024*1024?null:blob;
}
export function usePrivatePreviewSrc(src:string|undefined|null):string|undefined{
 const context=useContext(PreviewContext),token=context?.token,shop=context?.shop;
 const path=src&&shop?privatePreviewPath(src,shop):null;
 const [resolved,setResolved]=useState<{shop:string;path:string;token:string;url:string}>();
 useEffect(()=>{
  if(!path||!token||!shop)return;
  const controller=new AbortController();let objectUrl:string|undefined;
  void fetchPreview(path,token,controller.signal).then(blob=>{
    if(!blob||controller.signal.aborted)return;
    objectUrl=URL.createObjectURL(blob);
    setResolved({shop,path,token,url:objectUrl});
  }).catch(()=>{/* Never fall back to an unauthenticated private URL. */});
  return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[token,shop,path]);
 if(!path)return src?publicMediaPath(src):undefined;
 return resolved&&resolved.shop===shop&&resolved.path===path&&resolved.token===token?resolved.url:undefined;
}
export function PreviewImage({src,...props}:ImgHTMLAttributes<HTMLImageElement>){
 const display=usePrivatePreviewSrc(src);
 return <img {...props} src={display}/>;
}
