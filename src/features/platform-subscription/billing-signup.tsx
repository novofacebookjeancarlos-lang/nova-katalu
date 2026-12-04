import { useEffect } from "react";
import { useActionNotification } from "../../ui/vitrina/action-feedback";
import {motion,useReducedMotion} from "motion/react";
import {RippleButton} from "../../ui/vitrina/motion/ripple-button";
import { ArrowRight, CircleCheck, LockKeyhole } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

export function BillingIdentityFields({name,onName,busy,sandbox}:{name:string;onName:(value:string)=>void;busy:boolean;sandbox:boolean}){
  const id=useId();
  return <><label htmlFor={id+"-name"}>Nome para faturamento<input id={id+"-name"} name="billingName" required minLength={3} maxLength={120} autoComplete="name" value={name} disabled={busy} onChange={event=>onName(event.target.value)}/></label><label htmlFor={id+"-document"}>{sandbox?"CPF ou CNPJ fictício de teste":"CPF ou CNPJ"}<input id={id+"-document"} name="cpfCnpj" required minLength={11} maxLength={20} autoComplete="off" inputMode="numeric" disabled={busy}/></label></>;
}

export function BillingSignup({ name, onName, busy, sandbox, onSubmit }: {
  name: string; onName: (value: string) => void; busy: boolean; sandbox: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const reduce=useReducedMotion();
  const [show, setShow] = useState(false);
  return <section className="my-plan-activation" aria-labelledby="plan-activate-title">
    <div className="my-plan-section-heading">
      <div>
        <h2 id="plan-activate-title">Ative sua assinatura mensal</h2>
        <p>Depois da confirmação do pagamento, o acesso ao plano contratado será liberado.</p>
      </div>
    </div>
    {!show ? <button type="button" className="my-plan-primary" onClick={() => setShow(true)}>
      Continuar para pagamento <ArrowRight size={17} aria-hidden="true" />
    </button> : <motion.form initial={reduce?false:{opacity:0,y:8}} animate={{opacity:1,y:0}} className="my-plan-signup-form" onSubmit={onSubmit} aria-busy={busy}>
      <BillingIdentityFields name={name} onName={onName} busy={busy} sandbox={sandbox}/>
      <p className="my-plan-secure"><LockKeyhole size={16} aria-hidden="true" />
        {sandbox ? "A cobrança é processada no Asaas Sandbox. Não use documentos reais." : "A assinatura mensal é cobrada pelo Asaas."}</p>
      <div className="my-plan-form-actions">
        <RippleButton type="submit" className="my-plan-primary" disabled={busy}>
          {busy ? "Preparando pagamento…" : sandbox ? "Gerar mensalidade de teste" : "Gerar Pix"} <ArrowRight size={17} aria-hidden="true" />
        </RippleButton>
        <button type="button" className="my-plan-secondary" disabled={busy} onClick={() => setShow(false)}>
          Voltar aos planos
        </button>
      </div>
    </motion.form>}
  </section>;
}

export function BillingFeedback({ message, error }: { message: string; error: boolean }) {
  const toast=useActionNotification();
  useEffect(()=>{if(message)toast(error?"error":"info",message);},[message,error,toast]);
  if (!message) return null;
  return <div className="my-plan-feedback" role={error ? "alert" : "status"} data-error={error}>
    <p>{!error && <CircleCheck size={17} aria-hidden="true" />}{message}</p>
  </div>;
}
