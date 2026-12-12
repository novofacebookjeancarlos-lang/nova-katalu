import {BrandLink} from "../../components/brand-link";
import {PlanCards} from "../commercial-ui/plan-cards";
import "./public-plans.css";
export function PublicPlans({domain}:{domain:string}){
 return <main className="public-plans"><header className="public-plans-header">
  <BrandLink href={`https://${domain}/`}/><a href={`https://app.${domain}/?area=acesso`}>Já tenho uma conta</a>
 </header><div className="public-plans-content">
  <h1>Escolha o plano ideal para sua loja</h1>
  <p>Crie sua conta, confirme seu e-mail e contrate. Você configura sua vitrine depois.</p>
  <PlanCards accountHref={`https://app.${domain}/?area=acesso&modo=cadastro`}/>
 </div></main>;
}
