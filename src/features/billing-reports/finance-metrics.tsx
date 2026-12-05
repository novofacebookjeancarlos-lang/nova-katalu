import type { ReactNode } from "react";

/** Presentational only. Receives already-authorized values; never calculates money. */
export type FinanceMetricItem={label:string;value:ReactNode;detail:string};
export function FinanceMetrics({items}:{items:readonly FinanceMetricItem[]}){
 return <dl className="finance-metrics">{items.map(item=><div className="finance-metric" key={item.label}>
  <dt>{item.label}</dt><dd>{item.value}</dd><small>{item.detail}</small>
 </div>)}</dl>;
}
