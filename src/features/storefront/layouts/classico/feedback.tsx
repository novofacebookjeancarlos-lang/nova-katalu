import {useEffect} from "react";
import {useActionNotification,type Kind} from "../../../../lib/action-feedback-state";
export function ActionFeedback({message,kind,className}:{message:string;kind:Kind;className?:string}){
 const notify=useActionNotification();
 useEffect(()=>{if(message)notify(kind,message);},[message,kind,notify]);
 return message?<p className={className} data-bag-parts={className} data-error={kind==="error"} role={kind==="error"?"alert":"status"}>{message}</p>:null;
}
