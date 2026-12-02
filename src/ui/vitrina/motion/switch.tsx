// React-controlled adaptation of drk/motion switch, MIT.
import {useId,type ReactNode} from "react";
import "./interactions.css";
export function MotionSwitch({checked,onChange,children,disabled}:{checked:boolean;onChange:(next:boolean)=>void;children:ReactNode;disabled?:boolean}){
 const id=useId();
 return <div className="store-payment-choice km-switch-row"><button type="button" role="switch" aria-checked={checked} aria-labelledby={id} disabled={disabled} className="m-switch" onClick={()=>onChange(!checked)}><span className="m-switch-thumb" aria-hidden="true"/></button><span id={id} onClick={()=>{if(!disabled)onChange(!checked)}}>{children}</span></div>;
}
