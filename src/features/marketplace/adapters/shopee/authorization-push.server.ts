import {createHash} from "node:crypto";
import {decimalId,integer,invalid,record} from "../../provider-protocol.server.ts";
import type {MarketplaceEnvironment} from "../../contract.ts";
import {verifyShopeePush} from "./signing.ts";

/** Authenticated authorization notification, NOT a stock/order event.
 * Persist only normalized metadata after a separate approved durable inbox
 * contract. Do not disconnect a newly reauthorized seller from an old push. */
export type ShopeeAuthorizationHint=Readonly<{
 environment:MarketplaceEnvironment;eventKey:string;kind:"authorized"|"revoked"|"expiring";
 occurredAt:number;shopIds:readonly string[];expiryPages:readonly {page:number;total:number;expiresBefore:number;shopIds:readonly string[]}[];
}>;
type Configuration=Readonly<{url:string;partnerId:string;partnerKey:string;environment:MarketplaceEnvironment}>;
function ids(value:unknown):string[]{
 if(!Array.isArray(value)||value.length>1000)throw invalid();
 return value.map(decimalId);
}
export function decodeShopeeAuthorizationPush(config:Configuration,raw:Uint8Array,authorization:string):ShopeeAuthorizationHint{
 if(raw.length===0||raw.length>128*1024||!verifyShopeePush(config.partnerKey,config.url,raw,authorization))throw invalid();
 if(config.environment!=="sandbox"&&config.environment!=="production")throw invalid();
 let value:unknown;try{value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw));}catch{throw invalid();}
 const root=record(value),code=root.code,stamp=integer(root.timestamp,1,9999999999);
 if(code!==1&&code!==2&&code!==12)throw invalid();
 if(code!==12||root.partner_id!==undefined){if(decimalId(root.partner_id)!==decimalId(config.partnerId))throw invalid();}
 if(!Array.isArray(root.data)||root.data.length===0||root.data.length>1000)throw invalid();
 const shopIds=new Set<string>(),expiryPages:{page:number;total:number;expiresBefore:number;shopIds:string[]}[]=[];
 for(const input of root.data){
  const row=record(input);
  if(code===12){
   const page=integer(row.page_no,1,10000),total=integer(row.total_page,page,10000),expiresBefore=integer(row.expire_before,1,9999999999);
   const list=ids(row.shop_expire_soon??[]);list.forEach(id=>shopIds.add(id));expiryPages.push({page,total,expiresBefore,shopIds:list});
  }else{
   if(row.shop_id!==undefined&&row.shop_id!==0&&row.shop_id!=="0")shopIds.add(decimalId(row.shop_id));
   if(row.shop_id_list!==undefined)ids(row.shop_id_list).forEach(id=>shopIds.add(id));
  }
  if(shopIds.size>1000)throw invalid();
 }
 if(!shopIds.size)throw invalid(); // merchant/user-only grants are not in V1
 return {environment:config.environment,eventKey:createHash("sha256").update(config.environment+"|"+config.url+"|").update(raw).digest("hex"),
  kind:code===1?"authorized":code===2?"revoked":"expiring",occurredAt:stamp,shopIds:[...shopIds].sort(),expiryPages};
}
