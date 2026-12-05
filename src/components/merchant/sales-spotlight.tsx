import {useMemo,useState} from "react";
import {ArrowUpRight,BarChart3} from "lucide-react";
import {Link} from "@tanstack/react-router";
import {money} from "../../lib/brand";
import type {Order} from "../../features/orders";
import {AnimatedBackground} from "../../ui/vitrina/motion/animated-background";
import {MoneyTicker} from "../../ui/vitrina/motion/number-ticker";
import "./sales-spotlight.css";
const iso=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"});
const label=new Intl.DateTimeFormat("pt-BR",{day:"2-digit",month:"2-digit",timeZone:"UTC"});
export function SalesSpotlight({orders}:{orders:Order[]}){
 const [period,setPeriod]=useState(7);
 const [selected,setSelected]=useState<number>();
 const days=useMemo(()=>{
  const today=new Date(iso.format(new Date())+"T12:00:00Z");
  const result=Array.from({length:period},(_,i)=>{const d=new Date(today.getTime()-(period-1-i)*86400000);return {key:d.toISOString().slice(0,10),label:label.format(d),value:0,count:0};});
  const byDay=new Map(result.map(d=>[d.key,d]));
  orders.forEach(o=>{if(o.status!=="paid"&&!(o.status==="requested"&&o.confirmed_at))return;const date=new Date(o.confirmed_at||o.created_at);if(!Number.isFinite(date.getTime()))return;const item=byDay.get(iso.format(date));if(item){item.value+=o.total_cents;item.count++;}});
  return result;
 },[orders,period]);
 const total=days.reduce((n,d)=>n+d.value,0),count=days.reduce((n,d)=>n+d.count,0),max=Math.max(1,...days.map(d=>d.value));
 const active=selected===undefined?undefined:days[selected];
 // Zero confirmed sales should not consume a full mobile screen with an empty graph.
 // The paid/confirmed predicates must remain identical to the revenue calculation above.
 const hasConfirmedSale=orders.some(o=>o.status==="paid"||(o.status==="requested"&&Boolean(o.confirmed_at)));
 if(!hasConfirmedSale)return <section className="sales-spotlight ss-zero" aria-labelledby="spotlight-title">
  <div className="ss-summary"><h2 id="spotlight-title"><BarChart3 size={17} aria-hidden="true"/> Faturamento</h2>
   <div className="ss-number"><MoneyTicker value={0}/></div><p>Nenhuma venda confirmada ainda</p>
  </div>
  <div className="ss-zero-guide"><strong>Seu histórico começa com a primeira venda</strong>
   <p>O gráfico será exibido quando houver vendas confirmadas. Pedidos pendentes não entram no faturamento.</p>
   <Link className="ss-link" to="/painel" search={{secao:"pedidos"}}>Conferir pedidos <ArrowUpRight size={16} aria-hidden="true"/></Link>
  </div>
 </section>;
 return <section className="sales-spotlight" aria-labelledby="spotlight-title">
 <div className="ss-summary"><h2 id="spotlight-title"><BarChart3 size={17} aria-hidden="true"/> Faturamento</h2><div className="ss-number"><MoneyTicker value={total}/></div><p>{count} venda{count===1?"":"s"} registrada{count===1?"":"s"} nos últimos {period} dias</p><Link className="ss-link" to="/painel" search={{secao:"faturamento"}}>Abrir financeiro <ArrowUpRight size={16}/></Link></div>
 <div className="ss-visual"><div className="ss-head"><div><strong>Receita por dia</strong><small>{active?active.label+" · "+money(active.value):"Vendas confirmadas"}</small></div><div className="ss-period vitrina-segments" role="group" aria-label="Período do gráfico"><AnimatedBackground activeId={String(period)}>{[7,30].map(n=><button type="button" key={n} data-id={String(n)} aria-pressed={period===n} onClick={()=>{setPeriod(n);setSelected(undefined);}}>{n} dias</button>)}</AnimatedBackground></div></div>
 <div className="ss-chart" key={period} role="group" aria-label="Faturamento diário">{days.map((day,i)=><button key={day.key} className="ss-column" type="button" aria-label={day.label+": "+money(day.value)} title={day.label+" · "+money(day.value)} aria-pressed={selected===i} onClick={()=>setSelected(i)} onFocus={()=>setSelected(i)} onPointerEnter={()=>setSelected(i)}><span style={{height:Math.max(2,day.value/max*100)+"%",animationDelay:Math.min(i*25,450)+"ms"}}/></button>)}</div>
 <div className="ss-axis"><span>{days[0]?.label}</span><span>{days[days.length-1]?.label}</span></div>
 <small className="ss-note">{count?"Baseado nos pedidos carregados no painel.":"Sem vendas confirmadas neste período."}</small></div>
 </section>;
}
