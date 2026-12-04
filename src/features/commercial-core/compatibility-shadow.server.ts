/** Read-only comparison. Never grants access or changes the current SQL authority.
 * Store-scoped access must already be validated at the HTTP boundary.
 */
import type {TrustedCommercialContext,CommercialAction,AccessDecision} from './contracts.ts';
import {assertTrustedContext,assertServiceCode} from './offers.ts';
import type {CommercialDbClient} from './persistence.server.ts';
import {readCommercialAccess} from './use-cases.ts';
import type {CommercialReadPort} from './contracts.ts';
import {compareCommercialAuthority,type LegacyDecision,type ShadowMismatch} from './compatibility-shadow.ts';

export type ShadowObservation=Readonly<{source:'legacy'|'commercial';storeId:string;serviceCode:string;
 asOf:string;legacyBillingStatus:string|null;differences:readonly ShadowMismatch[];errors:readonly string[]}>;
function checked<T>(name:string,data:T|null,error:{message:string}|null,errors:string[]):T|null {
 if(error){errors.push(name+'_UNAVAILABLE');return null;}return data;
}
/** For the coordinator's controlled synthetic rollout. No control-plane writes. */
export async function compareLiveCommercialAuthority(ctx:TrustedCommercialContext,
 args:{serviceCode:string;today:string;action:CommercialAction;resource?:string;
  featureEnabled:boolean;needsBasePlan:boolean;requestedQuantity?:number},
 db:CommercialDbClient,read:CommercialReadPort,log:(row:ShadowObservation)=>void|Promise<void>):Promise<ShadowObservation>{
 assertTrustedContext(ctx);assertServiceCode(args.serviceCode);
 const errors:string[]=[];
 const [store,merchant,limits,upgrade,billing]=await Promise.all([
  db.rpc<boolean>('store_access_allowed',{shop:ctx.storeId}),
  db.rpc<boolean>('merchant_paid_access',{shop:ctx.storeId}),
  db.rpc<{maxProducts:number|null;maxPhotos:number;productCount:number}>('merchant_plan_limits',{shop:ctx.storeId}),
  db.rpc<boolean>('upgrade_entitlement_allowed',{shop:ctx.storeId,requested_kind:args.serviceCode}),
  db.rpc<string>('personalized_billing_status',{shop:ctx.storeId}),
 ]);
 const storeAllowed=checked('store_access_allowed',store.data,store.error,errors);
 const merchantAllowed=checked('merchant_paid_access',merchant.data,merchant.error,errors);
 const planLimits=checked('merchant_plan_limits',limits.data,limits.error,errors);
 const addonAllowed=checked('upgrade_entitlement_allowed',upgrade.data,upgrade.error,errors);
 const legacyStatus=checked('personalized_billing_status',billing.data,billing.error,errors);
 // personalized_private.billing_state remains private: personalized_billing_status is its public read projection.
 let candidate:AccessDecision|null=null;
 try {candidate=await readCommercialAccess(ctx,args.serviceCode,args.action,{
   today:args.today,featureEnabled:args.featureEnabled,needsBasePlan:args.needsBasePlan,
   baseAccessAllowed:merchantAllowed===true,resource:args.resource,requestedQuantity:args.requestedQuantity},read);
 }catch{errors.push('commercial_candidate_unavailable');}
 const isPlan=args.serviceCode==='plan';
 const legacy:LegacyDecision={allowed:isPlan?storeAllowed===true:addonAllowed===true,
   status:legacyStatus??'unknown',limit:args.resource==='products'&&isPlan?planLimits?.maxProducts??null:
    args.resource==='photos_per_product'&&isPlan?planLimits?.maxPhotos??null:null,
   used:args.resource==='products'&&isPlan?planLimits?.productCount??null:null};
 const observation:ShadowObservation={source:'legacy',storeId:ctx.storeId,serviceCode:args.serviceCode,
  asOf:args.today,legacyBillingStatus:legacyStatus,differences:candidate&&errors.length===0?
   compareCommercialAuthority('live_shadow',args.today,legacy,candidate):[],errors};
 await log(observation);return observation;
}
