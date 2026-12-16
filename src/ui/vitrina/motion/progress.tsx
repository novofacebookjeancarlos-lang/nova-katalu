// Based on Magic UI ScrollProgress and shadcn-admin NavigationProgress (MIT).
import {useEffect,useRef} from "react";
import {useRouterState} from "@tanstack/react-router";
import "./interactions.css";
export function ScrollProgress(){
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{let frame=0;const update=()=>{frame=0;const max=document.documentElement.scrollHeight-window.innerHeight;const p=max>0?Math.max(0,Math.min(1,window.scrollY/max)):0;if(ref.current)ref.current.style.transform="scaleX("+p+")";};const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};update();window.addEventListener("scroll",schedule,{passive:true});window.addEventListener("resize",schedule);return()=>{window.removeEventListener("scroll",schedule);window.removeEventListener("resize",schedule);cancelAnimationFrame(frame);};},[]);
 return <div className="km-scroll-progress" aria-hidden="true" ref={ref}/>;
}
export function NavigationProgress({merchant=false}:{merchant?:boolean}={}){
 const status=useRouterState({select:state=>state.status});
 return <div className={merchant?"ui-root pt-navigation-progress":"km-navigation-progress"} hidden={status!=="pending"} aria-hidden="true"><span className={merchant?"pt-navigation-progress-bar":undefined}/></div>;
}
