import type {SupabaseClient} from "@supabase/supabase-js";
import {getScopedProviderToken} from "../commerce/provider-token.server.ts";
import type {ProviderToken} from "../commerce/oauth-providers.server.ts";
import {readOperationalDecision} from "../commerce/operational-authority.ts";
import type {CommercialOperation} from "../commerce/operation-contract.ts";
import {MarketplaceFault,type MarketplaceScope,type MarketplaceChannel} from "./contract.ts";
import {createMarketplacePorts} from "./postgres-ports.server.ts";

export type MarketplaceRefresh=(scope:MarketplaceScope,refresh:string)=>Promise<ProviderToken>;
/** Canonical commercial RPC still fails closed for channels not yet offered.
 * Do not expose this composition as a route until M4 rights and M6 approvals.
 * Sandbox only in M2; no live adapter or scheduled invocation registered. */
export function marketplaceComposition(db:SupabaseClient,channel:MarketplaceChannel,refresh:MarketplaceRefresh){
  const allowed=async(scope:MarketplaceScope)=>{
    if(scope.channel!==channel||scope.environment!=="sandbox")return false;
    const op=("integration."+channel) as CommercialOperation;
    return (await readOperationalDecision(db,scope.storeId,op)).allowed;
  };
  return createMarketplacePorts(db,{
    allowed,
    async getAccess(scope){
      if(!await allowed(scope))throw new MarketplaceFault("CONNECTION_DENIED");
      try{return await getScopedProviderToken(db,{
        storeId:scope.storeId,provider:scope.channel,environment:scope.environment,accountId:scope.accountId,
      },token=>refresh(scope,token));}
      catch{throw new MarketplaceFault("AUTH_REQUIRED");}
    },
  });
}
