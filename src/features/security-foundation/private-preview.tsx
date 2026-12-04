import {createContext,useContext,useEffect,useState,type ReactNode,type ImgHTMLAttributes} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {privatePreviewPath} from "./private-preview-path";
const PreviewContext=createContext<{db:SupabaseClient;shop:string}|null>(null);
export function PrivatePreviewProvider({db,shop,children}:{db:SupabaseClient;shop:string;children:ReactNode}){
 return <PreviewContext.Provider value={{db,shop}}>{children}</PreviewContext.Provider>;
}
export function usePrivatePreviewSrc(src:string|undefined|null):string|undefined{
 const context=useContext(PreviewContext),db=context?.db,shop=context?.shop;
 const path=src&&shop?privatePreviewPath(src,shop):null;
 const [resolved,setResolved]=useState<{db:SupabaseClient;shop:string;path:string;url:string}>();
 useEffect(()=>{
  if(!path||!db||!shop)return;
  const controller=new AbortController();let objectUrl:string|undefined;
  async function load(){
   try{
    const {data:{session}}=await db!.auth.getSession();
    if(!session||controller.signal.aborted)return;
    const response=await fetch(path!,{headers:{Authorization:"Bearer "+session.access_token},credentials:"same-origin",redirect:"error",cache:"no-store",signal:controller.signal});
    if(!response.ok||!/^image\/(jpeg|png|webp|avif)$/i.test(response.headers.get("content-type")??""))return;
    const blob=await response.blob();
    if(controller.signal.aborted||blob.size>5*1024*1024)return;
    objectUrl=URL.createObjectURL(blob);
    setResolved({db:db!,shop:shop!,path:path!,url:objectUrl});
   }catch{/* Never fall back to an unauthenticated private URL. */}
  }
  void load();
  return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[db,shop,path]);
 if(!path)return src??undefined;
 return resolved?.db===db&&resolved?.shop===shop&&resolved?.path===path?resolved.url:undefined;
}
export function PreviewImage({src,...props}:ImgHTMLAttributes<HTMLImageElement>){
 const display=usePrivatePreviewSrc(src);
 return <img {...props} src={display}/>;
}
