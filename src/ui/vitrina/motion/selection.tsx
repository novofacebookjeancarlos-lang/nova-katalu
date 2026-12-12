// Moving indicator and keyboard navigation adapted from drk/motion tabs, MIT.
import {useEffect,useRef,useState,type ReactNode,type KeyboardEvent} from "react";
import "./interactions.css";
export function nextIndex(current: number, key: string, count: number): number | null {
  if (key === "ArrowRight" || key === "ArrowDown") return (current + 1) % count;
  if (key === "ArrowLeft" || key === "ArrowUp") return (current - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}
export function MotionTabs({children,label,active}:{children:ReactNode;label:string;active:string}){
 const list=useRef<HTMLDivElement>(null);
 const [rect,setRect]=useState<{left:number;top:number;width:number;height:number}>();
 useEffect(()=>{
   const element=list.current;if(!element)return;
   const update=()=>{const item=element.querySelector<HTMLElement>('[role=tab][aria-selected=true]');if(item)setRect({left:item.offsetLeft,top:item.offsetTop,width:item.offsetWidth,height:item.offsetHeight});};
   update();const observer=new ResizeObserver(update);observer.observe(element);element.querySelectorAll('[role=tab]').forEach(item=>observer.observe(item));return()=>observer.disconnect();
 },[active]);
 function onKeyDown(event:KeyboardEvent<HTMLDivElement>){
  const items=Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]'));const index=items.findIndex(item=>item===event.target);if(index<0||!items.length)return;
  const target=nextIndex(index,event.key,items.length);if(target===null)return;event.preventDefault();items[target]?.focus();items[target]?.click();
 }
 return <div className="merchant-settings-tabs km-tab-track" ref={list} role="tablist" aria-label={label} onKeyDown={onKeyDown}>{rect&&<span className="km-tab-indicator" aria-hidden="true" style={{width:rect.width,height:rect.height,transform:"translate("+rect.left+"px,"+rect.top+"px)"}}/>}{children}</div>;
}
