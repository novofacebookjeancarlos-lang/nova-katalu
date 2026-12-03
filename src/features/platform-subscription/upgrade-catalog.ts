import { upgradeKinds, type UpgradeKind } from "./upgrade-policy";
export type UpgradeSummary = {
 kind:UpgradeKind;name:string;monthlyCents:number|null;status:string|null;allowed:boolean;
 paidUntil:string|null;renewalDue:string|null;graceUntil:string|null;cancelAtPeriodEnd:boolean;
 canContract:boolean;canInvoice:boolean;canCancel:boolean;cancellationPending:boolean;
};
export type UpgradeOverview={upgrades:UpgradeSummary[];sandbox:boolean};
export const upgrades = [
 {kind:"domain",title:"Domínio próprio",category:"Presença digital",publisher:"Katálu",description:"Tenha sua própria identidade na internet com o endereço da sua loja.",features:["Endereço personalizado","Certificado SSL e HTTPS","Configuração de DNS guiada"],detail:"Conecte um domínio que você já possui ao endereço público da sua loja. O registro do domínio não está incluído na mensalidade."},
 {kind:"bulk_ai",title:"Katálu IA em lote",category:"Produtividade",publisher:"Katálu",description:"Melhore fotos e descrições de vários produtos sem editar um por um.",features:["Até 5 produtos por lote","Prévia e aprovação individual","Orçamento de créditos antes da execução"],detail:"Selecione produtos, informe o que deseja melhorar e revise cada resultado antes de publicar. O consumo de IA é cobrado em créditos da carteira existente, além de eventual mensalidade do upgrade."},
 {kind:"google_feed",title:"Google Shopping",category:"Marketing e vendas",publisher:"Google Merchant Center",description:"Prepare seu catálogo para ser encontrado por consumidores no Google.",features:["Feed XML e TSV por variação","Diagnóstico de produtos e imagens","URL exclusiva para o Merchant Center"],detail:"Exige loja virtual com checkout online e endereço reivindicado no Merchant Center. A aprovação dos produtos é feita pelo Google. O upgrade não cria campanhas pagas."},
 {kind:"erp_export",title:"ERP e Contador",category:"Gestão financeira",publisher:"Katálu · Bling",description:"Centralize relatórios e conecte sua rotina de gestão ao ERP.",features:["Exportação CSV e Excel","Relatório mensal para o contador","Importação inicial de produtos Bling"],detail:"Exporte pedidos, produtos, estoque, clientes e financeiro. O Bling está em piloto de importação de produtos simples; envio de vendas e sincronização de estoque ainda não estão homologados."},
] as const satisfies readonly {kind:UpgradeKind;title:string;category:string;publisher:string;description:string;features:readonly string[];detail:string}[];
export type UpgradeInfo=typeof upgrades[number];
const legacy:Record<string,UpgradeKind>={dominio:"domain","ia-lote":"bulk_ai","google-shopping":"google_feed","erp-contador":"erp_export"};
export function legacyUpgrade(value:unknown):UpgradeKind|undefined{
 return typeof value==="string"&&Object.hasOwn(legacy,value)?legacy[value]:undefined;
}
export function parseUpgrade(value:unknown):UpgradeKind|undefined{return upgradeKinds.find(kind=>kind===value);}
export function upgradeState(item:UpgradeSummary){
 if(item.cancellationPending)return {label:"Em conciliação",tone:"warning"};
 if(item.allowed)return {label:"Acesso liberado",tone:"success"};
 if(item.status==="late")return {label:"Em atraso",tone:"warning"};
 if(item.status==="suspended")return {label:"Suspenso",tone:"danger"};
 if(item.status==="pending")return {label:"Aguardando pagamento",tone:"warning"};
 if(item.canContract)return {label:"Disponível",tone:"success"};
 return {label:"Em preparação",tone:"neutral"};
}
