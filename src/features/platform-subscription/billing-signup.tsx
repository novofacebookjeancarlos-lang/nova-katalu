import { ArrowRight, CircleCheck, LockKeyhole } from "lucide-react";
import { useState, type FormEvent } from "react";

export function BillingSignup({ name, onName, busy, sandbox, onSubmit }: {
  name: string; onName: (value: string) => void; busy: boolean; sandbox: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [show, setShow] = useState(false);
  return <section className="my-plan-activation" aria-labelledby="plan-activate-title">
    <div className="my-plan-section-heading">
      <div>
        <h2 id="plan-activate-title">Ative sua assinatura mensal</h2>
        <p>Depois da confirmação do pagamento, o catálogo poderá ser publicado.</p>
      </div>
    </div>
    {!show ? <button type="button" className="my-plan-primary" onClick={() => setShow(true)}>
      Continuar para pagamento <ArrowRight size={17} aria-hidden="true" />
    </button> : <form className="my-plan-signup-form" onSubmit={onSubmit} aria-busy={busy}>
      <label htmlFor="plan-billing-name">Nome para faturamento
        <input id="plan-billing-name" name="billingName" required minLength={3} maxLength={120}
          autoComplete="name" value={name} disabled={busy} onChange={event => onName(event.target.value)} />
      </label>
      <label htmlFor="plan-billing-document">{sandbox ? "CPF ou CNPJ fictício de teste" : "CPF ou CNPJ"}
        <input id="plan-billing-document" name="cpfCnpj" required minLength={11} maxLength={20}
          autoComplete="off" inputMode="numeric" placeholder={sandbox ? "Somente dados de teste" : undefined} disabled={busy} />
      </label>
      <p className="my-plan-secure"><LockKeyhole size={16} aria-hidden="true" />
        {sandbox ? "A cobrança é processada no Asaas Sandbox. Não use documentos reais." : "A assinatura mensal é cobrada pelo Asaas."}</p>
      <div className="my-plan-form-actions">
        <button type="submit" className="my-plan-primary" disabled={busy}>
          {busy ? "Preparando pagamento…" : sandbox ? "Gerar mensalidade de teste" : "Gerar Pix"} <ArrowRight size={17} aria-hidden="true" />
        </button>
        <button type="button" className="my-plan-secondary" disabled={busy} onClick={() => setShow(false)}>
          Voltar aos planos
        </button>
      </div>
    </form>}
  </section>;
}

export function BillingFeedback({ message, error }: { message: string; error: boolean }) {
  if (!message) return null;
  return <div className="my-plan-feedback" role={error ? "alert" : "status"} data-error={error}>
    <p>{!error && <CircleCheck size={17} aria-hidden="true" />}{message}</p>
  </div>;
}
