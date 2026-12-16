import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { LoaderCircle, CheckCircle2, AlertCircle } from "lucide-react";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger";
  busy?: boolean;
  feedback?: {busyLabel:string;successLabel?:string;confirmed?:boolean;errorLabel?:string;failed?:boolean};
};
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {variant="secondary",busy=false,disabled,type="button",className,children,feedback,...props},ref
) {
  const state=busy?"busy":feedback?.confirmed&&feedback.successLabel?"success":feedback?.failed&&feedback.errorLabel?"error":"idle";
  const slots: [string,ReactNode][] = feedback ? [
    ["idle",children],["busy",<><LoaderCircle className="ui-button-spinner" aria-hidden="true"/>{feedback.busyLabel}</>],
    ...(feedback.successLabel?[["success",<><CheckCircle2 aria-hidden="true"/>{feedback.successLabel}</>]] as [string,ReactNode][]:[]),
    ...(feedback.errorLabel?[["error",<><AlertCircle aria-hidden="true"/>{feedback.errorLabel}</>]] as [string,ReactNode][]:[]),
  ] : [];
  return <button {...props} ref={ref} type={type} className={["ui-button",className].filter(Boolean).join(" ")}
    data-variant={variant} data-state={state} disabled={disabled||busy} aria-busy={busy||undefined}>
    {feedback?<span className="ui-button-content">{slots.map(([key,label])=><span key={key} className="ui-button-slot" data-visible={key===state} aria-hidden={key!==state||undefined}>{label}</span>)}</span>:busy?<><LoaderCircle className="ui-button-spinner" aria-hidden="true"/>{children}</>:children}
  </button>;
});
