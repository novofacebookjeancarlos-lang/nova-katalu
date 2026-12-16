import { cloneElement, forwardRef, useId, type ReactElement, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes, type ReactNode } from "react";
type ControlProps = {id?:string;required?:boolean;"aria-describedby"?:string;"aria-invalid"?:boolean|"true"|"false"|"grammar"|"spelling";"aria-label"?:string;"aria-labelledby"?:string};
export function Field({label,hint,error,children}:{label:string;hint?:string;error?:string;children:ReactElement<ControlProps>}) {
  const uid=useId(),id=children.props.id??uid;
  const described=[...new Set([...(children.props["aria-describedby"]??"").split(/\s+/),hint?uid+"-hint":"",error?uid+"-error":""].filter(Boolean))].join(" ");
  return <div className="ui-field">
    <label className="ui-label" htmlFor={id}>{label}{children.props.required&&!label.includes("*")&&<span className="ui-required" aria-hidden="true">*</span>}</label>
    {cloneElement(children,{id,"aria-describedby":described||undefined,"aria-invalid":error?true:children.props["aria-invalid"]})}
    {hint&&<p className="ui-field-hint" id={uid+"-hint"}>{hint}</p>}
    {error&&<p className="ui-field-error" id={uid+"-error"} role="alert">{error}</p>}
  </div>;
}
export const Input=forwardRef<HTMLInputElement,InputHTMLAttributes<HTMLInputElement>>(function Input({className,...props},ref){
  return <input {...props} ref={ref} className={["ui-input",className].filter(Boolean).join(" ")}/>;
});
export const Select=forwardRef<HTMLSelectElement,SelectHTMLAttributes<HTMLSelectElement>>(function Select({className,children,...props},ref){
  return <select {...props} ref={ref} className={["ui-input",className].filter(Boolean).join(" ")}>{children}</select>;
});
export const Textarea=forwardRef<HTMLTextAreaElement,TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({className,...props},ref){
  return <textarea {...props} ref={ref} className={["ui-input","ui-textarea",className].filter(Boolean).join(" ")}/>;
});
type ChoiceProps=Omit<InputHTMLAttributes<HTMLInputElement>,"type"|"role"> & {label:ReactNode};
export function Choice({label,kind="checkbox",...props}:ChoiceProps&{kind?:"checkbox"|"radio"|"switch"}){
  return <label className="ui-choice"><input {...props} className="ui-choice-input" type={kind==="radio"?"radio":"checkbox"} role={kind==="switch"?"switch":undefined}/><span className="ui-choice-copy">{label}</span></label>;
}
