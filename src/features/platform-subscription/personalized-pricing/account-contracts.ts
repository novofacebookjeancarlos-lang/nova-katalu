import type { PlanSelection } from "./calculate-plan.ts";
import type { BaseTerms, VideoTerms } from "./quote.server.ts";
import type { PixPayment } from "../pix-payment.ts";
export type ContractKind = "plan"|"video";
export type ContractSummary = {
  kind:ContractKind; status:string; monthlyCents:number; paidUntil:string|null; renewalDue:string|null;
  graceUntil:string|null; hasProvider:boolean; cancelAtPeriodEnd:boolean;
  active:BaseTerms|VideoTerms|null; pending:BaseTerms|VideoTerms|null;
};
export type PersonalizedAccount = {
  trial:{startedAt:string;endsAt:string;firstDueOn:string;active:boolean;revoked:boolean}|null;
  trialAvailable:boolean;
  contracts:ContractSummary[]; canStart:boolean; videoEnabled:boolean;
  usage:{ initialized:boolean; products:number; maxPhotosOnProduct:number; videos:number; views:number|null };
  legacyLifetime:boolean;
};
export type PersonalizedInvoice = {kind:ContractKind;monthlyCents:number;pix:PixPayment|null};
export function contractedSelection(contracts:ContractSummary[]):PlanSelection|undefined{
  const base=contracts.find(x=>x.kind==="plan");
  const terms=base?.pending??base?.active;
  if(terms?.kind!=="plan")return;
  const video=contracts.find(x=>x.kind==="video");
  const vt=video?.pending??video?.active;
  return {tipo:terms.sales_mode==="catalog"?"catalogo":"loja",faixaProdutos:terms.max_products,faixaFotos:terms.max_photos_per_product,
    ...(vt?.kind==="video"?{videoHospedagem:vt.max_videos,videoViews:vt.max_views_per_cycle}:{})};
}
