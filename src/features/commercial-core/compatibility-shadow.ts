/** Pure comparison logger. NEVER used to authorize real traffic or change existing RPC outcomes. */
import type {AccessDecision} from './contracts.ts';
export type LegacyDecision=Readonly<{allowed:boolean;status:string;limit:number|null;used:number|null}>;
export type ShadowMismatch=Readonly<{
  scenario:string;storeId:string;serviceCode:string;asOf:string;
  code:'ACCESS_DIFFERENCE'|'LIMIT_DIFFERENCE'|'CONSUMPTION_DIFFERENCE';
  legacy:string;candidate:string;
}>;
export function compareCommercialAuthority(scenario:string,asOf:string,legacy:LegacyDecision,newDecision:AccessDecision):readonly ShadowMismatch[]{
  const common={scenario,storeId:newDecision.storeId,serviceCode:newDecision.serviceCode,asOf};
  const issues:ShadowMismatch[]=[];
  if(legacy.allowed!==newDecision.allowed)issues.push({...common,code:'ACCESS_DIFFERENCE',
   legacy:String(legacy.allowed),candidate:String(newDecision.allowed)});
  if(legacy.limit!==newDecision.limit&&newDecision.limit!=='unlimited')issues.push({...common,code:'LIMIT_DIFFERENCE',
   legacy:String(legacy.limit),candidate:String(newDecision.limit)});
  if(legacy.used!==newDecision.used)issues.push({...common,code:'CONSUMPTION_DIFFERENCE',
   legacy:String(legacy.used),candidate:String(newDecision.used)});
  return issues;
}
