import type { ReactNode } from "react";
export type Column<T>={key:string;label:string;render:(row:T)=>ReactNode};
export function DataList<T>({caption,columns,rows,rowKey,columnLayout}:{caption:string;columns:readonly Column<T>[];rows:readonly T[];rowKey:(row:T)=>string;columnLayout?:"tablet-actions"}){
  return <div className="ui-data-scroll"><table className="ui-data-list" role="table" data-column-layout={columnLayout}><caption className="ui-sr-only">{caption}</caption>
    <thead className="ui-data-head" role="rowgroup"><tr role="row">{columns.map(c=><th className="ui-data-heading" role="columnheader" scope="col" key={c.key}>{c.label}</th>)}</tr></thead>
    <tbody className="ui-data-body" role="rowgroup">{rows.map(row=><tr className="ui-data-row" role="row" key={rowKey(row)}>{columns.map(c=><td className="ui-data-cell" role="cell" key={c.key}><span className="ui-data-label" aria-hidden="true">{c.label}</span><div className="ui-data-value">{c.render(row)}</div></td>)}</tr>)}</tbody>
  </table></div>;
}
