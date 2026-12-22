import * as React from "react";

// From STILLFORM src/lib/hooks.ts and src/components/Reveal.tsx, MIT.
function useReducedMotion(): boolean {
 const [reduced,setReduced]=React.useState(false);
 React.useEffect(()=>{
  const media=window.matchMedia("(prefers-reduced-motion: reduce)");
  const update=()=>setReduced(media.matches);
  update();media.addEventListener("change",update);
  return ()=>media.removeEventListener("change",update);
 },[]);
 return reduced;
}
function useInView<T extends Element>(options:IntersectionObserverInit={rootMargin:"0px 0px -12% 0px"}){
 const ref=React.useRef<T|null>(null),reduced=useReducedMotion(),[seen,setSeen]=React.useState(false);
 React.useEffect(()=>{
  const node=ref.current;if(!node||seen)return;
  if(typeof IntersectionObserver==="undefined"){setSeen(true);return;}
  const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){setSeen(true);observer.disconnect();}},options);
  observer.observe(node);return ()=>observer.disconnect();
 },[seen]);
 return [ref,seen||reduced] as const;
}
export function Reveal({as:Tag="div",delay=0,className="",children}:{as?:"div"|"li"|"section"|"figure"|"article";delay?:number;className?:string;children:React.ReactNode}){
 const [ref,shown]=useInView<HTMLElement>();
 return <Tag ref={ref as React.Ref<never>} data-sf-reveal={shown} className={`pm-sf-reveal ${shown?"translate-y-0 opacity-100":"translate-y-5 opacity-0"} ${className}`} style={{transitionDelay:shown?`${delay}ms`:undefined}}>{children}</Tag>;
}
