import {MarketplaceFault,type MarketplaceScope,type PublicationPayload} from "../../contract.ts";
import {bearer,cents,decimalId,identityMismatch,integer,invalid,providerJson,record,textField} from "../../provider-protocol.server.ts";
import {mercadoLivreMeRequest,verifyMercadoLivreIdentity} from "./oauth.server.ts";
import {legacyMediaKey,parseMediaReference} from "../../../security-foundation/media-read-policy.ts";

const origin="https://api.mercadolibre.com";
const mediaOrigin="https://app.kataluu.com.br";
type Attribute=Readonly<{id:string;value_id?:string;value_name?:string}>;
export type MercadoLivrePublicationConfiguration=Readonly<{categoryId:string;listingTypeId:string;condition:"new"|"used";attributes:readonly Attribute[]}>;
export type MercadoLivrePublicationDependencies=Readonly<{send:(request:Request)=>Promise<Response>;publicMediaAllowed:(shop:string,key:string)=>Promise<boolean>}>;
const unsupported=()=>new MarketplaceFault("UNSUPPORTED_OPERATION");
const review=()=>new MarketplaceFault("STOCK_REVIEW");
function request(access:string,path:string,payload?:unknown){
 return new Request(origin+path,{method:payload===undefined?"GET":"POST",headers:{...bearer(access),
  ...(payload===undefined?{}:{"Content-Type":"application/json"})},body:payload===undefined?undefined:JSON.stringify(payload),
  redirect:"error",signal:AbortSignal.timeout(15000)});
}
function categoryId(value:string){
 if(!/^MLB[0-9]{1,20}$/.test(value))throw invalid();return value;
}
function attributeId(value:unknown){
 const id=textField(value,100);if(!/^[A-Z0-9_-]+$/.test(id))throw invalid();return id;
}
function attrs(input:readonly Attribute[]){
 if(!Array.isArray(input)||input.length>200)throw invalid();
 const seen=new Set<string>();
 return input.map(raw=>{
  const id=attributeId(raw.id);
  if(seen.has(id)||(raw.value_id===undefined)===(raw.value_name===undefined))throw invalid();
  seen.add(id);
  return raw.value_id!==undefined?{id,value_id:textField(raw.value_id,100)}:{id,value_name:textField(raw.value_name,255)};
 });
}
async function images(scope:MarketplaceScope,payload:PublicationPayload,deps:MercadoLivrePublicationDependencies,max:number){
 const photos=[...new Set([...(payload.variantPhoto?[payload.variantPhoto]:[]),...payload.photos])];
 if(!photos.length||photos.length>max)throw review();
 return Promise.all(photos.map(async raw=>{
  let key=legacyMediaKey(raw);
  if(!key){
   let url:URL;try{url=new URL(raw,mediaOrigin);}catch{throw invalid();}
   if(url.origin!==mediaOrigin||url.pathname!=="/api/media"||url.username||url.password||url.hash||
      url.searchParams.getAll("key").length!==1||[...url.searchParams.keys()].some(k=>k!=="key"))throw invalid();
   key=url.searchParams.get("key");
  }
  const ref=key?parseMediaReference(key):null;
  if(!ref||ref.shop!==scope.storeId.toLowerCase()||ref.area!=="product"||!await deps.publicMediaAllowed(scope.storeId,ref.key))throw identityMismatch();
  const source=new URL("/api/media",mediaOrigin);source.searchParams.set("key",ref.key);
  return {source:source.href};
 }));
}
function requireAttributes(value:unknown,attributes:readonly {id:string}[],condition:"new"|"used"){
 if(!Array.isArray(value)||value.length>1000)throw invalid();
 const present=new Set(attributes.map(a=>a.id));
 for(const raw of value){
  const row=record(raw),tags=record(row.tags??{});
  if((tags.required===true||condition==="new"&&tags.new_required===true)&&!present.has(attributeId(row.id)))throw review();
 }
}
/** Preflight ONLY. Uses canonical M2 payload and selected category/attributes.
 * No call to POST /items, no positive stock fallback, no local listing ACK. */
export async function prepareMercadoLivrePublication(access:string,scope:MarketplaceScope,payload:PublicationPayload,
 config:MercadoLivrePublicationConfiguration,deps:MercadoLivrePublicationDependencies){
 if(scope.channel!=="mercado_livre"||scope.environment!=="sandbox"||payload.initialStock!==0)throw unsupported();
 const me=record(await providerJson(mercadoLivreMeRequest(access),deps.send));
 verifyMercadoLivreIdentity(me,decimalId(scope.accountId));
 if(!Array.isArray(me.tags)||!me.tags.includes("test_user"))throw new MarketplaceFault("CONNECTION_DENIED");
 const up=me.tags.includes("user_product_seller"),id=categoryId(config.categoryId);
 const [categoryValue,attributeValue]=await Promise.all([
   providerJson(request(access,"/categories/"+id),deps.send),
   providerJson(request(access,"/categories/"+id+"/attributes"),deps.send),
 ]);
 const category=record(categoryValue),settings=record(category.settings);
 if(category.id!==id||!Array.isArray(category.children_categories)||category.children_categories.length||
    settings.listing_allowed!==true||settings.status!=="enabled"||settings.adult_content!==false||
    !Array.isArray(settings.currencies)||!settings.currencies.includes("BRL")||
    !Array.isArray(settings.buying_modes)||!settings.buying_modes.includes("buy_it_now")||
    !Array.isArray(settings.item_conditions)||!settings.item_conditions.includes(config.condition))throw review();
 const maxTitle=integer(settings.max_title_length,1,300),maxPhotos=integer(settings.max_pictures_per_item,1,100);
 const title=textField(payload.name,maxTitle);
 const priceCents=integer(payload.priceCents,1,2147483647);
 if(settings.minimum_price!=null&&priceCents<cents(settings.minimum_price))throw review();
 if(settings.maximum_price!=null&&priceCents>cents(settings.maximum_price))throw review();
 if(!/^[a-z][a-z0-9_]{1,40}$/.test(config.listingTypeId))throw invalid();
 const attributes=attrs(config.attributes);requireAttributes(attributeValue,attributes,config.condition);
 const pictures=await images(scope,payload,deps,maxPhotos);
 const body={...(up?{family_name:title}:{title}),category_id:id,price:priceCents/100,currency_id:"BRL",
  available_quantity:0,buying_mode:"buy_it_now",listing_type_id:config.listingTypeId,condition:config.condition,pictures,attributes};
 if(Array.isArray(attributeValue)&&attributeValue.some(raw=>record(record(raw).tags??{}).conditional_required===true)){
  const conditional=record(await providerJson(request(access,"/categories/"+id+"/attributes/conditional",body),deps.send));
  if(!Array.isArray(conditional.required_attributes)||conditional.required_attributes.length>1000)throw invalid();
  const present=new Set(attributes.map(x=>x.id));
  if(conditional.required_attributes.some(raw=>!present.has(attributeId(record(raw).id))))throw review();
 }
 let response:Response;
 try{response=await deps.send(request(access,"/items/validate",body));}catch{throw new MarketplaceFault("TRANSIENT_READ");}
 await response.body?.cancel().catch(()=>{});
 if(response.status===429)throw new MarketplaceFault("RATE_LIMIT",60);
 if(response.status===401||response.status===403)throw new MarketplaceFault("AUTH_REQUIRED");
 if(response.status!==204)throw review();
 return {body,result:{validated:true as const,variantId:payload.variantId,requestKey:payload.requestKey,initialStock:0 as const,model:up?"user_product" as const:"legacy" as const}};
}

/** Public preflight result deliberately omits the remote request body. */
export async function preflightMercadoLivrePublication(access:string,scope:MarketplaceScope,payload:PublicationPayload,
 config:MercadoLivrePublicationConfiguration,deps:MercadoLivrePublicationDependencies){
 return (await prepareMercadoLivrePublication(access,scope,payload,config,deps)).result;
}
