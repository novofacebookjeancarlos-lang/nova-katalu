import {ChevronLeft,ChevronRight} from "lucide-react";
export type ControlPage={page:number;total:number;pageSize:number;onChange:(page:number)=>void};
export function ControlPagination({page,total,pageSize,onChange}:ControlPage){
 const pages=Math.max(1,Math.ceil(total/pageSize)),current=Math.max(1,Math.min(page,pages));
 const start=total?(current-1)*pageSize+1:0,end=Math.min(current*pageSize,total);
 return <nav className="ctrl-pagination" aria-label="Paginação dos registros">
  <small aria-live="polite">{total===0?"Nenhum registro":total===1?"1 registro":`${start}–${end} de ${total.toLocaleString("pt-BR")} registros`}</small>
  {pages>1&&<div><button aria-label="Página anterior" type="button" disabled={current<=1} onClick={()=>onChange(current-1)}><ChevronLeft size={17} aria-hidden="true"/></button><span aria-live="polite" className="ctrl-page-number">{current} / {pages}</span><button aria-label="Próxima página" type="button" disabled={current>=pages} onClick={()=>onChange(current+1)}><ChevronRight size={17} aria-hidden="true"/></button></div>}
 </nav>;
}
