import {ArrowRight,RefreshCw} from "lucide-react";
import {UiIsland,Button as ActionButton,InlineNotice as InlineStatus,Card as Panel,Stack} from "../../ui";
import {WorkspaceActions as ActionBar} from "../../ui/patterns/layout";
import {lastCoveredDate,money,planAccountSummary,shortDate,type CommercialState} from "./contracts";

export function PlanOverview({rights,onRefresh,busy=false}:{rights:CommercialState;onRefresh?:()=>void;busy?:boolean}){
 const summary=planAccountSummary(rights);
 const name=rights.allowed&&rights.mode==="catalog"?"Catálogo":rights.allowed&&rights.mode==="storefront"?"Loja virtual":"Nenhum plano ativo";
 const end=rights.activeUntilExclusive;
 const date=summary.granted?(end?lastCoveredDate(end):rights.source==="lifetime"?"Sem prazo":"A confirmar"):summary.paid?shortDate(rights.nextDueOn):"Não confirmado";
 return <UiIsland><Panel title="Seu plano atual" description={rights.allowed?(rights.mode==="storefront"?"Venda com checkout online":"Vitrine online e pedidos pelo WhatsApp"):"Consulte sua situação antes de contratar."}>
  <InlineStatus tone={rights.allowed?"success":"warning"}>{summary.label}</InlineStatus>
  <div className="pt-account-summary" aria-label="Situação do plano">
   <div><span>Plano</span><strong>{name}</strong></div>
   <div><span>{summary.granted?"Forma de acesso":"Mensalidade dos itens ativos"}</span><strong>{summary.granted?(rights.source==="trial"?"Teste gratuito":"Cortesia / benefício"):summary.monthly===null?"Não confirmada":money(summary.monthly)}</strong></div>
   <div><span>{summary.granted?"Acesso válido até":"Próximo vencimento"}</span><strong>{date}</strong></div>
  </div>
  {summary.granted&&<p>{rights.source==="trial"?"Você está no período de teste. Nenhum pagamento foi realizado.":"O acesso atual é um benefício, não uma assinatura paga. Confira abaixo os pagamentos confirmados."}</p>}
  <Stack>
   <h3 className="pt-account-heading">Limites e utilização</h3>
   <div className="pt-account-summary" aria-label="Limites da loja">
    <div><span>Produtos cadastrados</span><strong>{rights.productsUsed??"—"} de {rights.allowed?rights.limits?.products??"—":"—"}</strong>
     {summary.percent!==null&&<><progress style={{width:"100%",accentColor:"var(--ui-color-brand)"}} aria-label="Utilização de produtos" max={100} value={summary.percent}/><span>{summary.remaining} vagas disponíveis</span></>}
    </div>
    <div><span>Fotos por produto</span><strong>{rights.allowed?rights.limits?.photos_per_product??"—":"—"}</strong><span>Limite individual de cada produto</span></div>
    <div><span>Domínio próprio</span><strong>{rights.allowed&&rights.services?.includes("custom_domain")?"Incluso":"Consulte seu plano"}</strong></div>
   </div>
   {summary.remaining===0&&typeof rights.productsUsed==="number"&&rights.limits&&rights.productsUsed>rights.limits.products&&<InlineStatus tone="warning">Você ultrapassou o limite de produtos.</InlineStatus>}
  </Stack>
  {onRefresh&&<ActionBar><ActionButton variant="secondary" disabled={busy} onClick={onRefresh}><RefreshCw size={15} aria-hidden="true"/> Atualizar situação</ActionButton>
   {rights.allowed&&<>{rights.source!=="trial"&&<a className="ui-button" data-variant="primary" href="/painel?secao=upgrades">Turbine seu plano <ArrowRight size={16} aria-hidden="true"/></a>}<a className="ui-button" data-variant={rights.source==="trial"?"primary":"secondary"} href="/painel">Ir para o painel</a></>}</ActionBar>}
 </Panel></UiIsland>;
}
