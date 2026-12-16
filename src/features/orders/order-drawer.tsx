import { useEffect, type ReactNode } from "react";
import { Dialog } from "../../ui";
export function OrderDrawer({open,locked,title,subtitle,opener,onDismiss,onExited,children}:{open:boolean;locked:boolean;title:string;subtitle:string;opener:HTMLElement|null;onDismiss:()=>void;onExited:()=>void;children:ReactNode}){
 useEffect(()=>{if(!open){onExited();if(opener?.isConnected)opener.focus();}},[open]);
 return <Dialog open={open} title={title} description={subtitle} busy={locked} variant="sheet" closeLabel="Fechar pedido" onClose={onDismiss}>{children}</Dialog>;
}
