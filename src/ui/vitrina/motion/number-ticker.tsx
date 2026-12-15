/* Adapted from Magic UI Number Ticker (MIT). See docs/third-party. */
import {useEffect,useRef} from "react";
import {animate,useInView,useReducedMotion} from "motion/react";
import {money} from "../../../lib/brand";
import {interactionTiming} from "../../../lib/interaction-timing";

export function MoneyTicker({value}:{value:number}){
 const ref=useRef<HTMLSpanElement>(null);
 const displayed=useRef(value);
 const visible=useInView(ref,{once:true});
 const reduced=useReducedMotion();
 useEffect(()=>{
  const update=(latest:number)=>{displayed.current=latest;if(ref.current)ref.current.textContent=money(Math.round(latest));};
  if(reduced||!visible){update(value);return;}
  const animation=animate(displayed.current,value,{duration:interactionTiming.expand/1000,ease:"easeOut",onUpdate:update});
  return()=>animation.stop();
 },[value,visible,reduced]);
 return <><span className="sr-only">{money(value)}</span><span ref={ref} aria-hidden="true">{money(value)}</span></>;
}
