import { useEffect, useState, type RefObject } from "react";
export function useViewport(stage: RefObject<HTMLElement|null>) {
  const [vp,setVp]=useState({w:390,h:800,ready:false});
  useEffect(()=>{
    const el=stage.current;
    if(!el)return;
    const resize=()=>setVp({w:Math.max(1,el.clientWidth),h:Math.max(1,el.clientHeight),ready:true});
    resize();
    const observer=new ResizeObserver(resize);
    observer.observe(el);
    return ()=>observer.disconnect();
  },[stage]);
  return vp;
}
