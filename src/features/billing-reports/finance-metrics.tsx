import type { ReactNode } from "react";

/** Presentational only. Receives already-authorized values; never calculates money. */
export type FinanceMetricItem={label:string;value:ReactNode;detail:string};
export function FinanceMetrics({items}:{items:readonly FinanceMetricItem[]}){
 return <dl className="pt-stat-grid">{items.map(item=><div className="pt-stat-tile" key={item.label}>
  <dt className="pt-stat-label">{item.label}</dt><dd className="pt-money"><strong className="pt-stat-value">{item.value}</strong><small className="ui-muted">{item.detail}</small></dd>
 </div>)}</dl>;
}
