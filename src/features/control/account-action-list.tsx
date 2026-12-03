import {UserRoundPen,Mail,KeyRound,LogOut,ShieldOff,ShieldCheck,Trash2,ChevronRight,type LucideIcon} from "lucide-react";
import type {AccountRow} from "./accounts-contracts";
export type AccountAction="invite"|"edit_name"|"edit_email"|"reset_password"|"suspend"|"reactivate"|"revoke_sessions"|"delete";
type Item={id:AccountAction;label:string;detail:string;icon:LucideIcon;danger?:boolean;disabled?:boolean};
function ActionRow({item,onSelect}:{item:Item;onSelect:(id:AccountAction)=>void}){
 const Icon=item.icon;
 return <button type="button" aria-label={item.label} className="ctrl-account-action" data-danger={item.danger||undefined} disabled={item.disabled} onClick={()=>onSelect(item.id)}><span className="ctrl-action-icon"><Icon size={17} aria-hidden="true"/></span><span className="ctrl-action-copy"><strong>{item.label}</strong><small>{item.detail}</small></span><ChevronRight className="ctrl-action-arrow" size={16} aria-hidden="true"/></button>;
}
export function AccountActionList({account,onSelect}:{account:AccountRow;onSelect:(id:AccountAction)=>void}){
 const profile:Item[]=[{id:"edit_name",label:"Alterar nome",detail:"Atualizar os dados do perfil",icon:UserRoundPen},{id:"edit_email",label:"Alterar e-mail",detail:account.blocked?"Reative a conta para alterar o e-mail":"Atualizar o endereço de acesso",icon:Mail,disabled:account.blocked}];
 const access:Item[]=[{id:"reset_password",label:"Redefinir senha",detail:"Definir uma nova credencial",icon:KeyRound},{id:"revoke_sessions",label:"Encerrar sessões",detail:"Desconectar os dispositivos",icon:LogOut}];
 const restrictions:Item[]=[account.blocked?{id:"reactivate",label:"Reativar conta",detail:"Restabelecer o acesso",icon:ShieldCheck}:{id:"suspend",label:"Suspender conta",detail:"Bloquear acesso sem excluir dados",icon:ShieldOff,danger:true},...(!account.store_id?[{id:"delete" as const,label:"Excluir conta",detail:"Remover permanentemente",icon:Trash2,danger:true}]:[])];
 return <div className="ctrl-account-groups">{[{title:"Dados da conta",items:profile},{title:"Segurança",items:access},{title:"Controle de acesso",items:restrictions}].map(group=><section className="ctrl-account-group" key={group.title}><h3>{group.title}</h3><div className="ctrl-action-list">{group.items.map(item=><ActionRow key={item.id} item={item} onSelect={onSelect}/>)}</div></section>)}</div>;
}
