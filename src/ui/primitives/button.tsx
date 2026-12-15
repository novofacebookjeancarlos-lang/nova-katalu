import { forwardRef, type ButtonHTMLAttributes } from "react";
import { LoaderCircle } from "lucide-react";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger";
  busy?: boolean;
};
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {variant="secondary",busy=false,disabled,type="button",className,children,...props},ref
) {
  return <button {...props} ref={ref} type={type} className={["ui-button",className].filter(Boolean).join(" ")}
    data-variant={variant} disabled={disabled||busy} aria-busy={busy||undefined}>
    {busy&&<LoaderCircle className="ui-button-spinner" aria-hidden="true"/>}{children}
  </button>;
});
