import type { ReactNode } from "react";

/** Presentational only. Receives already-authorized values; never calculates money. */
export type FinanceMetricItem={label:string;value:ReactNode;detail:string};
export function FinanceMetrics({items}:{items:readonly FinanceMetricItem[]}){
 return <dl className="finance-metrics">{items.map(item=><div className="finance-metric" key={item.label}>
  <dt>{item.label}</dt><dd><strong className="finance-metric-value">{item.value}</strong><small>{item.detail}</small></dd>
 </div>)}</dl>;
}
