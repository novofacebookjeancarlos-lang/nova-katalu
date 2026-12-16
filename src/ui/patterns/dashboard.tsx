import {useEffect,useRef,useState,useId,type ReactNode,type PointerEvent as ReactPointerEvent} from "react";
import {Button} from "../primitives/button";
import {ArrowUpRight} from "lucide-react";
export function CountValue({value,format}:{value:number;format:(n:number)=>string}){
 const [shown,setShown]=useState(value),last=useRef(value),element=useRef<HTMLSpanElement>(null);
 useEffect(()=>{
   const from=last.current;if(from===value)return;
   if(matchMedia("(prefers-reduced-motion: reduce)").matches){last.current=value;setShown(value);return;}
   const duration=Number.parseFloat(element.current?getComputedStyle(element.current).getPropertyValue("--ui-duration-number"):"");
   if(!Number.isFinite(duration)||duration<=0){last.current=value;setShown(value);return;}
   const start=performance.now();let frame=0;
   function tick(t:number){const p=Math.min(1,(t-start)/duration);const n=Math.round(from+(value-from)*(1-(1-p)**3));last.current=n;setShown(n);if(p<1)frame=requestAnimationFrame(tick);}
   frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame);
 },[value]);
 return <><span className="ui-sr-only">{format(value)}</span><span ref={element} aria-hidden="true">{format(shown)}</span></>;
}
type HeroMetric={label:string;value:ReactNode;detail:string;icon:ReactNode;action:(content:ReactNode)=>ReactNode};
export function DashboardHero({title,description,metrics,action}:{title:string;description:string;metrics:readonly HeroMetric[];action?:ReactNode}){
 return <section className="pt-dashboard-hero"><div className="pt-dashboard-hero-head"><div className="pt-dashboard-copy"><h1 className="pt-dashboard-title">{title}</h1><p className="pt-dashboard-caption">{description}</p></div>{action}</div><div className="pt-dashboard-metrics">{metrics.map(m=>m.action(<><div className="pt-metric-label">{m.icon}<span>{m.label}</span></div><strong className="pt-metric-number">{m.value}</strong><div className="pt-metric-footer"><span>{m.detail}</span><ArrowUpRight className="pt-metric-icon" aria-hidden="true"/></div></>))}</div></section>;
}
export function DashboardPanel({title,description,action,children}:{title:string;description?:string;action?:ReactNode;children:ReactNode}){
 const id=useId();return <section className="pt-dashboard-panel" aria-labelledby={id}><header className="pt-panel-header"><div className="pt-panel-copy"><h2 className="pt-panel-title" id={id}>{title}</h2>{description&&<p className="pt-panel-caption">{description}</p>}</div>{action}</header>{children}</section>;
}
export function DashboardRows({children}:{children:ReactNode}){return <div className="pt-dashboard-rows">{children}</div>;}
export function DashboardRow({icon,title,description,value,status}:{icon:ReactNode;title:string;description?:string;value?:ReactNode;status?:ReactNode}){
 return <article className="pt-dashboard-row"><span className="pt-row-icon">{icon}</span><div className="pt-row-copy"><strong className="pt-row-title">{title}</strong>{description&&<small className="pt-row-caption">{description}</small>}</div>{value&&<strong className="pt-row-value">{value}</strong>}{status&&<div className="pt-row-status">{status}</div>}</article>;
}
type Point={label:string;value:number};
export function RevenueChart({points,format,selected,onSelect}:{points:readonly Point[];format:(n:number)=>string;selected:number;onSelect:(n:number)=>void}){
 const id=useId(),svg=useRef<SVGSVGElement>(null);
 const [viewport,setViewport]=useState({width:600,height:240});
 useEffect(()=>{
  const element=svg.current;if(!element)return;
  function measure(){
   const rect=element!.getBoundingClientRect(),width=Math.round(rect.width),height=Math.round(rect.height);
   if(width>0&&height>0)setViewport(previous=>previous.width===width&&previous.height===height?previous:{width,height});
  }
  measure();const observer=new ResizeObserver(measure);observer.observe(element);return()=>observer.disconnect();
 },[]);
 const {width,height}=viewport,max=Math.max(1,...points.map(p=>p.value));
 const left=Math.min(Math.floor(width*.42),Math.max(65,format(max).length*7+10)),right=12,top=12,bottom=24,base=height-bottom;
 const x=(i:number)=>left+(width-left-right)*i/Math.max(1,points.length-1),y=(v:number)=>base-(base-top)*v/max;
 const line=points.map((p,i)=>[x(i),y(p.value)].join(",")).join(" ");
 const area=points.length?left+","+base+" "+line+" "+x(points.length-1)+","+base:"";
 const active=points[selected];
 function selectAtPointer(event:ReactPointerEvent<SVGSVGElement>){
  if(!points.length)return;
  const matrix=event.currentTarget.getScreenCTM();if(!matrix)return;
  const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
  const index=Math.max(0,Math.min(points.length-1,Math.round((point.x-left)/(width-left-right)*(points.length-1))));
  if(index!==selected)onSelect(index);
 }
 return <div className="pt-revenue-chart"><div className="pt-chart-current" aria-live="polite">{active?active.label+" · "+format(active.value):"Selecione um dia"}</div>
 <svg ref={svg} className="pt-chart-svg" viewBox={"0 0 "+width+" "+height} role="img" aria-label="Receita diária de vendas confirmadas" onPointerDown={selectAtPointer} onPointerMove={event=>{if(event.pointerType==="mouse")selectAtPointer(event);}}><defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="pt-chart-fill"/><stop offset="1" className="pt-chart-fade"/></linearGradient></defs>
 {[0,1,2,3,4].map(i=>{const val=max*i/4;return <g key={i}><line className="pt-chart-grid" x1={left} x2={width-right} y1={y(val)} y2={y(val)}/><text className="pt-chart-axis" x={left-6} y={y(val)+4} textAnchor="end">{format(Math.round(val))}</text></g>})}
 {points.length>0&&<><polygon fill={"url(#"+id+")"} points={area}/><polyline className="pt-chart-line" points={line}/>{active&&<circle className="pt-chart-point" cx={x(selected)} cy={y(active.value)} r={4}/>}</>}
 {points.map((p,i)=>(i===0||i===points.length-1||i%Math.max(1,Math.ceil(points.length/5))===0)&&<text key={i} className="pt-chart-axis" x={x(i)} y={height-4} textAnchor={i===points.length-1?"end":i===0?"start":"middle"}>{p.label}</text>)}
 </svg>
 <div className="pt-chart-controls"><Button aria-label="Dia anterior" disabled={selected<=0} onClick={()=>onSelect(selected-1)}>Anterior</Button><span className="pt-chart-current">{active?.label}</span><Button aria-label="Próximo dia" disabled={selected>=points.length-1} onClick={()=>onSelect(selected+1)}>Próximo</Button></div>
 <label className="pt-chart-slider"><span className="ui-sr-only">Selecionar dia do gráfico</span><input className="pt-chart-range" type="range" min={0} max={Math.max(0,points.length-1)} value={selected} onChange={e=>onSelect(Number(e.currentTarget.value))} aria-valuetext={active?active.label+" "+format(active.value):undefined}/></label>
 </div>;
}

export function OrderProgress({sold,pending,orders}:{sold:number;pending:number;orders:number}){
 const other=Math.max(0,orders-sold-pending),sum=Math.max(1,sold+pending+other),parts=[{label:"Confirmados",n:sold,tone:"confirmed"},{label:"Pendentes",n:pending,tone:"pending"},{label:"Outros",n:other,tone:"other"}];
 let offset=0;
 return <div className="pt-order-progress"><svg className="pt-order-progress-svg" viewBox="0 0 100 4" preserveAspectRatio="none" role="img" aria-label={parts.map(p=>p.label+": "+p.n).join(", ")}>{parts.map(p=>{const x=offset;offset+=p.n/sum*100;return <rect key={p.tone} className="pt-chart-part" data-tone={p.tone} x={x} y="0" width={p.n/sum*100} height="4"/>})}</svg><div className="pt-order-progress-legend">{parts.map(p=><span key={p.tone} className="pt-order-progress-label"><span className="pt-chart-dot" data-tone={p.tone} aria-hidden="true"/>{p.label} ({p.n})</span>)}</div></div>;
}
export function CatalogBars({items}:{items:readonly {label:string;value:number}[]}){
 const max=Math.max(1,...items.map(i=>i.value));
 return <div className="pt-catalog-bars">{items.map(i=><div className="pt-catalog-bar-row" key={i.label}><span className="pt-catalog-bar-label">{i.label}</span><svg className="pt-catalog-bar-svg" viewBox="0 0 100 6" preserveAspectRatio="none" role="img" aria-label={i.label+": "+i.value}><rect className="pt-catalog-bar-bg" x="0" y="0" width="100" height="6"/><rect className="pt-catalog-bar-fill" x="0" y="0" width={i.value/max*100} height="6"/></svg><strong className="pt-catalog-bar-value">{i.value.toLocaleString("pt-BR")}</strong></div>)}</div>;
}
