import {useEffect,useState} from "react";
import {usePrivatePreviewState} from "../../security-foundation/private-preview-state";
export const imageCandidates=(sources:readonly string[])=>[...new Set(sources.filter(Boolean))];
/** Resolve only authorized candidate URLs; views own their own fallback and markup. */
export function useResilientImageAttempt(sources:readonly string[],lazy:boolean){
 const [index,setIndex]=useState(0);
 const resolved=usePrivatePreviewState(sources[index],lazy);
 useEffect(()=>{if(resolved.state==="failed"&&index<sources.length)setIndex(i=>i+1);},[resolved.state,index,sources.length]);
 return {resolved,exhausted:index>=sources.length,fail:()=>setIndex(i=>i+1)};
}
export function usePreviewImageState(src:string|undefined,loading?:string){
 const display=usePrivatePreviewState(src,loading==="lazy");
 const [failed,setFailed]=useState<string>();
 return {display,unavailable:display.state==="failed"||failed===display.url&&!!failed,fail:()=>setFailed(display.url)};
}
