import {useState,type FormEvent} from "react";
import {BillingIdentityFields} from "../billing-signup";
import {formatBillingMoney as money} from "../plan-account";
export type BillingDetails={billingName:string;cpfCnpj:string};
export function TrialConfirmation({cents,busy,sandbox,name,resuming,onSubmit,onBack}:{cents:number;busy:boolean;sandbox:boolean;name:string;resuming:boolean;onSubmit:(details:BillingDetails)=>Promise<boolean>;onBack?:()=>void}){
 const [billingName,setBillingName]=useState(name);
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();if(busy)return;const data=new FormData(e.currentTarget);await onSubmit({billingName:String(data.get("billingName")??""),cpfCnpj:String(data.get("cpfCnpj")??"")});}
 return <section className="my-plan-activation" aria-labelledby="trial-confirm-title"><h3 id="trial-confirm-title">{resuming?"Concluir ativação":"Confirme seus 30 dias grátis"}</h3>
  <p>Hoje: <strong>R$ 0,00</strong>. Primeira mensalidade de <strong>{money(cents)}</strong> em 30 dias a partir da adesão. Depois, o mesmo valor por mês via Pix.</p>
  <form className="my-plan-signup-form" onSubmit={e=>void submit(e)} aria-busy={busy}>
   <BillingIdentityFields name={billingName} onName={setBillingName} busy={busy} sandbox={sandbox}/>
   <p>Esses dados identificam sua assinatura no Asaas. Nenhum Pix precisa ser pago agora.</p>
   <button type="submit" className="my-plan-primary" disabled={busy}>{busy?"Confirmando assinatura…":resuming?"Concluir teste grátis":"Testar por 30 dias"}</button>
   {onBack&&<button type="button" className="my-plan-secondary" disabled={busy} onClick={onBack}>Voltar aos planos</button>}
  </form>
 </section>;
}
