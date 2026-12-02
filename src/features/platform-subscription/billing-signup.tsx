import { ArrowRight, CircleCheck, ExternalLink, LockKeyhole } from "lucide-react";
import { useState, type FormEvent } from "react";

export function BillingSignup({ name, onName, busy, onSubmit, sandbox }: {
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
      <label htmlFor="plan-billing-document">{sandbox ? "CPF ou CNPJ fictício de teste" : "CPF ou CNPJ do titular"}
        <input id="plan-billing-document" name="cpfCnpj" required minLength={11} maxLength={20}
          autoComplete="off" inputMode="numeric" placeholder={sandbox ? "Somente dados de teste" : "Informe seu documento"} disabled={busy} />
      </label>
      <p className="my-plan-secure"><LockKeyhole size={16} aria-hidden="true" />
        {sandbox ? "A cobrança é processada no Asaas Sandbox. Não use documentos reais." : "Pagamento real processado com segurança pelo Asaas."}</p>
      <div className="my-plan-form-actions">
        <button type="submit" className="my-plan-primary" disabled={busy}>
          {busy ? "Preparando pagamento…" : sandbox ? "Gerar mensalidade de teste" : "Gerar minha mensalidade"} <ArrowRight size={17} aria-hidden="true" />
        </button>
        <button type="button" className="my-plan-quiet" disabled={busy} onClick={() => setShow(false)}>
          Voltar aos planos
        </button>
      </div>
    </form>}
  </section>;
}

export function BillingFeedback({ message, error, invoice, waiting, sandbox }: {
  message: string; error: boolean; invoice: string; waiting: boolean; sandbox: boolean;
}) {
  if (!message && !invoice && !waiting) return null;
  return <div className="my-plan-feedback" role={error ? "alert" : "status"} aria-live="polite" data-error={error}>
    {message && <p>{!error && <CircleCheck size={17} aria-hidden="true" />}{message}</p>}
    {invoice && <a href={invoice} target="_blank" rel="noopener noreferrer" className="my-plan-primary">
      Abrir mensalidade no {sandbox ? "Asaas Sandbox" : "Asaas"} <ExternalLink size={17} aria-hidden="true" />
    </a>}
    {waiting && <small>Esta página atualiza a situação do plano quando o pagamento é confirmado pelo webhook.</small>}
  </div>;
}
