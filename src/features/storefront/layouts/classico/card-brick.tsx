import {useCardPaymentBrick,useCardChallengeBrick,type CardChallenge} from "../../../storefront-checkout/card-brick-state";
import type {CardData} from "../../../storefront-checkout/card-contract";
export type {CardChallenge} from "../../../storefront-checkout/card-brick-state";
export function CardPaymentBrick({publicKey,amountCents,maxInstallments,email,onPay}:{publicKey:string;amountCents:number;maxInstallments:number;email:string;onPay:(card:CardData)=>Promise<void>}){
 const {id,ready,problem}=useCardPaymentBrick({publicKey,amountCents,maxInstallments,email,onPay});
 return <section className="vs-bag-order" data-bag-parts="vs-bag-order" aria-label="Cartão de crédito ou débito">
  {!ready&&!problem&&<p role="status">Carregando formulário seguro de cartão…</p>}
  {problem&&<p role="alert">{problem}</p>}
  <div id={id}/>
 </section>;
}
export function CardChallengeBrick({publicKey,challenge}:{publicKey:string;challenge:CardChallenge}){
 const {id,problem}=useCardChallengeBrick({publicKey,challenge});
 return <section aria-label="Autenticação do banco"><p>Confirme a compra com seu banco quando solicitado.</p>{problem&&<p role="alert">Não foi possível abrir a autenticação. Aguarde a confirmação do estado antes de tentar novamente.</p>}<div id={id}/></section>;
}
