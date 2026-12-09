import {useState} from "react";
import {ArrowRight,ChevronDown,Plus} from "lucide-react";
import {signup} from "./auth-links";
import {PlanCards} from "../commercial-ui/plan-cards";

const questions=[
 ["Como funciona a contratação?","Escolha um plano, crie sua conta e confirme o e-mail. A contratação acontece antes da personalização da vitrine."],
 ["Posso configurar a loja depois?","Sim. Depois de contratar ou ativar uma cortesia válida, você configura layout, banner, produtos e informações no painel."],
 ["Posso vender pelo WhatsApp?","Sim. O plano Catálogo oferece uma vitrine para organizar produtos e receber pedidos pelo WhatsApp."],
 ["Quais layouts estão disponíveis?","Moda e Catálogo clássico. Você escolhe e personaliza depois de contratar."],
 ["Posso usar meu próprio domínio?","Sim. A conexão de um domínio próprio está inclusa no teste grátis e na assinatura, sem mensalidade extra. Você registra e renova o domínio diretamente com o provedor de sua escolha."],
 ["E se precisar de mais produtos ou fotos?","Você pode ampliar a capacidade pelo painel. O valor da nova mensalidade é informado antes da confirmação."],
];
export function Plans(){
 return <section className="kl-plan-band" id="planos"><div className="kl-container kl-section kl-plans">
  <div className="kl-section-intro"><h2>Seu negócio. Seu jeito de vender.</h2><p>Escolha o Catálogo para receber pedidos pelo WhatsApp ou a Loja virtual para vender com pagamento online. Amplie a capacidade apenas quando precisar.</p></div>
  <PlanCards accountHref={signup}/>
 </div></section>;
}
export function CommercialSections(){
 const [showAll,setShowAll]=useState(false);
 return <><section className="kl-container kl-section kl-faq" id="perguntas">
  <div className="kl-section-intro"><h2>Perguntas frequentes</h2></div>
  <div>{questions.map(([question,answer],i)=><details key={question} hidden={i>2&&!showAll}><summary>{question}<Plus aria-hidden="true" size={19}/></summary><p>{answer}</p></details>)}
  <button className="kl-expand" type="button" aria-expanded={showAll} onClick={()=>setShowAll(!showAll)}>{showAll?"Mostrar menos":"Ver mais perguntas"}<ChevronDown size={18}/></button></div>
 </section><section className="kl-container kl-ending"><h2>Seu próximo pedido começa aqui.</h2><a className="kl-button kl-button-mint" href={signup}>Criar minha conta<ArrowRight aria-hidden="true" size={19}/></a></section></>;
}
