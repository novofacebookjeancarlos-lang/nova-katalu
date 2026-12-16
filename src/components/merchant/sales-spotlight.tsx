import {useMemo,useState} from "react";
import {ArrowUpRight} from "lucide-react";
import {Link} from "@tanstack/react-router";
import {money} from "../../lib/brand";
import type {MerchantOverview} from "./use-merchant-overview";
import {DashboardPanel,RevenueChart,CountValue,Button,State} from "../../ui";
const iso=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"});
const label=new Intl.DateTimeFormat("pt-BR",{day:"2-digit",month:"2-digit",timeZone:"UTC"});
export function SalesSpotlight({daily,hasConfirmedSale}:{daily:MerchantOverview["daily"];hasConfirmedSale:boolean}){
 const [period,setPeriod]=useState(7),[selected,setSelected]=useState(0);
 const days=useMemo(()=>{
  const today=new Date(iso.format(new Date())+"T12:00:00Z");
  const result=Array.from({length:period},(_,i)=>{const d=new Date(today.getTime()-(period-1-i)*86400000);return {key:d.toISOString().slice(0,10),label:label.format(d),value:0,count:0};});
  const byDay=new Map(result.map(d=>[d.key,d]));
  for(const sale of daily){const item=byDay.get(sale.day);if(item){item.value=sale.value;item.count=sale.count;}}
  return result;
 },[daily,period]);
 const total=days.reduce((n,d)=>n+d.value,0),count=days.reduce((n,d)=>n+d.count,0);
 return <DashboardPanel title="Faturamento" description="Receita por dia · vendas confirmadas" action={hasConfirmedSale?<div className="pt-chart-period" role="group" aria-label="Período do gráfico">{[7,30].map(n=><Button key={n} className="pt-chart-period-button" variant={period===n?"primary":"secondary"} aria-pressed={period===n} onClick={()=>{setPeriod(n);setSelected(0);}}>{n} dias</Button>)}</div>:undefined}>
 <strong className="pt-chart-total"><CountValue value={total} format={money}/></strong>
 {hasConfirmedSale?<><p className="pt-panel-caption">{count} venda{count===1?"":"s"} registrada{count===1?"":"s"} nos últimos {period} dias</p><RevenueChart points={days} format={money} selected={Math.min(selected,days.length-1)} onSelect={setSelected}/><Link className="pt-dashboard-link" to="/painel" search={{secao:"faturamento"}}>Abrir financeiro<ArrowUpRight size={16} aria-hidden="true"/></Link></>:<State kind="empty" title="Nenhuma venda confirmada ainda" description="Seu histórico começa com a primeira venda. Pedidos pendentes não entram no faturamento." action={<Link className="pt-dashboard-link" to="/painel" search={{secao:"pedidos"}}>Conferir pedidos<ArrowUpRight size={16} aria-hidden="true"/></Link>}/>}
 </DashboardPanel>;
}
