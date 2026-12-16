import { useId, useRef, type ReactNode, type KeyboardEvent } from "react";
import { Button } from "./button";
type Tab={id:string;label:string;content:ReactNode};
export function Tabs({items,value,onChange,label}:{items:readonly Tab[];value:string;onChange:(id:string)=>void;label:string}){
  const uid=useId(),refs=useRef(new Map<string,HTMLButtonElement>());
  function key(event:KeyboardEvent<HTMLButtonElement>,index:number){
    const next=event.key==="ArrowRight"?(index+1)%items.length:event.key==="ArrowLeft"?(index+items.length-1)%items.length:event.key==="Home"?0:event.key==="End"?items.length-1:null;
    if(next===null)return;
    event.preventDefault();onChange(items[next].id);refs.current.get(items[next].id)?.focus();
  }
  return <div className="ui-tabs">
    <div className="ui-tab-list" role="tablist" aria-label={label}>{items.map((item,index)=><button key={item.id} ref={node=>{if(node)refs.current.set(item.id,node);else refs.current.delete(item.id);}} type="button" className="ui-tab" role="tab" id={uid+"-"+item.id} aria-controls={uid+"-panel-"+item.id} aria-selected={value===item.id} tabIndex={value===item.id?0:-1} onClick={()=>onChange(item.id)} onKeyDown={event=>key(event,index)}>{item.label}</button>)}</div>
    {items.map(item=><div key={item.id} className="ui-tab-panel" role="tabpanel" id={uid+"-panel-"+item.id} aria-labelledby={uid+"-"+item.id} hidden={item.id!==value} tabIndex={0}>{item.content}</div>)}
  </div>;
}
export function Pagination({page,total,onChange}:{page:number;total:number;onChange:(page:number)=>void}){
  return <nav className="ui-pagination" aria-label="Paginação"><Button disabled={page<=1} onClick={()=>onChange(page-1)}>Anterior</Button><span aria-live="polite">Página {page} de {total}</span><Button disabled={page>=total} onClick={()=>onChange(page+1)}>Próxima</Button></nav>;
}
