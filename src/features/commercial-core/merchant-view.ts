/** Single UI-facing contract for future premium SaaS pages; no component or network I/O.
 * Consumers must never infer access or payment from a button state.
 */
import type {AccessDecision,CommercialOffer,ContractSnapshot} from './contracts.ts';
import {assertCents} from './offers.ts';
export type MerchantCommercialCard=Readonly<{
 code:string;name:string;priceText:string;renewalText:string;
 statusText:string;usageText:string;canSubscribe:boolean;canCancel:boolean;
}>
export function moneyBRL(cents:number):string{
 assertCents(cents,true);
 return new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
}
export function merchantCommercialCard(offer:CommercialOffer,contract:ContractSnapshot|null,
 access:AccessDecision|null):MerchantCommercialCard{
 if(contract&&contract.serviceCode!==offer.serviceCode)throw Error('COMMERCIAL_VIEW_SERVICE_MISMATCH');
 const price=contract?.contractedCents??offer.unitCents;
 const used=access?.used??null,limit=access?.limit??null;
 const usage=access?.resource&&used!==null?`${used} de ${limit==='unlimited'?'uso ilimitado':limit??'limite não informado'}`:'—';
 const status=contract?.administrativeSuspended?'Suspenso':
  access?.allowed?'Disponível':contract?.status==='late'?'Pagamento em atraso':
  contract?.status==='pending'?'Aguardando pagamento':contract?.status==='canceled'?'Cancelado':
  'Não contratado';
 return {code:offer.serviceCode,name:offer.name,priceText:moneyBRL(price),
  renewalText:contract?.renewalDueOn??'Vencimento a confirmar',statusText:status,usageText:usage,
  canSubscribe:offer.sellable&&offer.featureEnabled&&(!contract||contract.status==='canceled'),
  canCancel:!!contract&&contract.status!=='canceled'&&!contract.renewalDisabledAt};
}
