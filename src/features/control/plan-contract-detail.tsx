import type {Courtesy} from "./operations-contracts";
import {formatBillingDate as date,formatBillingMoney as money} from "../platform-subscription/plan-account";
const states:Record<string,string>={legacy:"Contrato anterior",trial:"Teste grátis ativo",preparing:"Ativação pendente",current:"Em dia",grace_public:"Em atraso — vitrine liberada",grace_panel:"Vitrine bloqueada",support_locked:"Painel bloqueado — liberação manual",courtesy:"Cortesia administrativa",unavailable:"Indisponível"};
export function PlanContractDetail({data}:{data:Courtesy}){
 const next=data.selection;
 return <>
 <dl className="control-detail-list"><div><dt>Plano atual</dt><dd>{data.mode==="storefront"?"Loja virtual":data.mode==="catalog"?"Catálogo":"—"}</dd></div><div><dt>Situação de acesso</dt><dd>{states[data.access_state??""]??"—"}</dd></div><div><dt>Produtos em uso</dt><dd>{data.usage?.products??"—"}</dd></div><div><dt>Maior número de fotos por produto</dt><dd>{data.usage?.photos??"—"}</dd></div><div><dt>Próximo vencimento registrado</dt><dd>{date(data.next_due_on??null)}</dd></div></dl>
 {data.trial&&<p>Teste grátis: {data.trial.revoked?"Revogado":data.trial.billing_ready?"Recorrência vinculada":"Aguardando vinculação ao Asaas"} · Primeira mensalidade em {date(data.trial.first_due_on)}.</p>}
 {next&&<><h4>{next.status==="trial"?"Plano escolhido no teste":"Termos pendentes de ativação"}</h4><dl className="control-detail-list"><div><dt>Modalidade</dt><dd>{next.mode==="storefront"?"Loja virtual":"Catálogo"}</dd></div><div><dt>Limites selecionados</dt><dd>{next.products} produtos · {next.photos} fotos por produto</dd></div><div><dt>Valor selecionado</dt><dd>{money(next.monthly_cents)}/mês</dd></div><div><dt>Situação</dt><dd>{next.status==="synced"?"Programado no Asaas":next.status==="trial"?"Teste grátis":"Em confirmação"}</dd></div></dl></>}
 {!data.products&&!next&&<p>Contrato anterior sem seleção personalizada registrada. Não foram presumidos limites.</p>}
 </>;
}
