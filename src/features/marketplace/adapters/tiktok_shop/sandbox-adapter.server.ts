import {MarketplaceFault,type MarketplaceAdapter,type MarketplaceScope,type StockProjection} from "../../contract.ts";
import {providerJson} from "../../provider-protocol.server.ts";
import {selectTikTokShop,tikTokAuthorizedShopsRequest,type TikTokApp} from "./oauth.server.ts";
import {tikTokInventoryReadRequest,tikTokStockRequest,requireTikTokStockReceipt,verifyTikTokInventory} from "./catalog-protocol.server.ts";

type Dependencies=Readonly<{
 app:TikTokApp;
 send:(request:Request)=>Promise<Response>;
 now:()=>number;
 /** Trusted connection metadata, not browser input. Fixture only for now. */
 connection:(scope:MarketplaceScope)=>Promise<{scopes:readonly string[];sandboxAppVerified:boolean}|null>;
 warehouse:(scope:MarketplaceScope,projection:StockProjection)=>Promise<{warehouseId:string;currentQuantity:number}|null>;
}>;
const denied=()=>new MarketplaceFault("CONNECTION_DENIED");
const unsupported=()=>new MarketplaceFault("UNSUPPORTED_OPERATION");
const uncertain=()=>new MarketplaceFault("AMBIGUOUS_WRITE");

/** Unregistered adapter. No default transport, no persistent side effects.
 * The scope's sandbox flag alone does not prove a development shop. */
export function createTikTokSandboxAdapter(deps:Dependencies):MarketplaceAdapter{
 return {
   channel:"tiktok_shop",
   async verifyWebhook(){return null;},
   async fetchOrder(){throw unsupported();},
   async execute(){throw unsupported();},
   async setStock(access,scope,projection){
     if(scope.channel!=="tiktok_shop"||scope.environment!=="sandbox")throw denied();
     const connection=await deps.connection(scope);
     if(!connection?.sandboxAppVerified||!connection.scopes.includes("seller.authorization.info")||
       !connection.scopes.includes("seller.product.basic")||!connection.scopes.includes("seller.product.write"))throw denied();
     const mapping=await deps.warehouse(scope,projection);
     if(!mapping)throw unsupported();
     const shop=selectTikTokShop(await providerJson(tikTokAuthorizedShopsRequest(deps.app,access,deps.now()),deps.send),scope.accountId);
     const context={scope,shopId:shop.id,shopCipher:shop.cipher,access,scopes:connection.scopes};
     // Check previous remote projection and exactly one warehouse before writing.
     const previous={...projection,quantity:mapping.currentQuantity};
     const read=()=>providerJson(tikTokInventoryReadRequest(deps.app,context,projection,deps.now()),deps.send);
     verifyTikTokInventory(await read(),previous,mapping.warehouseId);
     if(mapping.currentQuantity===projection.quantity)return;
     const req=tikTokStockRequest(deps.app,context,projection,mapping.warehouseId,deps.now());
     try{
       requireTikTokStockReceipt(await providerJson(req,deps.send,true));
       verifyTikTokInventory(await read(),projection,mapping.warehouseId);
     }catch{throw uncertain();}
   },
 };
}
