import { forwardRef, type ButtonHTMLAttributes } from "react";
import { LoaderCircle, CheckCircle2, AlertCircle } from "lucide-react";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger";
  busy?: boolean;
  feedback?: {busyLabel:string;successLabel?:string;confirmed?:boolean;errorLabel?:string;failed?:boolean};
};
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {variant="secondary",busy=false,disabled,type="button",className,children,feedback,...props},ref
) {
  return <button {...props} ref={ref} type={type} className={["ui-button",className].filter(Boolean).join(" ")}
    data-variant={variant} disabled={disabled||busy} aria-busy={busy||undefined}>
    {busy?<><LoaderCircle className="ui-button-spinner" aria-hidden="true"/>{feedback?.busyLabel??children}</>:feedback?.confirmed&&feedback.successLabel?<><CheckCircle2 aria-hidden="true"/>{feedback.successLabel}</>:feedback?.failed&&feedback.errorLabel?<><AlertCircle aria-hidden="true"/>{feedback.errorLabel}</>:children}
  </button>;
});
