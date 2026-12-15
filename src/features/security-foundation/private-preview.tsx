import {useEffect,useMemo,useState,type ReactNode,type ImgHTMLAttributes} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {PrivatePreviewPool} from "./private-preview-pool.ts";
import {PreviewContext,fetchPreview,usePrivatePreviewState} from "./private-preview-state";
export {usePrivatePreviewState,usePrivatePreviewSrc} from "./private-preview-state";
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
export function PreviewImage({src,alt="",onError,loading,...props}:ImgHTMLAttributes<HTMLImageElement>){
 const display=usePrivatePreviewState(src,loading==="lazy");
 const [failed,setFailed]=useState<string>();
 if(display.state==="failed"||failed===display.url&&!!failed)return alt?<span role="img" aria-label={alt}>{alt}</span>:null;
 if(!display.url)return display.anchor?<span hidden ref={display.anchor}/>:null;
 return <img decoding="async" {...props} loading={loading} alt={alt} src={display.url} onError={event=>{setFailed(display.url);onError?.(event);}}/>;
}
