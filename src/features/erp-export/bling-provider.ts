import {z} from "zod";
export const blingApi="https://api.bling.com.br/Api/v3";
import {isFeatureVisible} from "../../lib/product-scope.ts";
export const blingEnabled=()=>isFeatureVisible("bling")&&process.env.KATALU_BLING_ENABLED==="true"&&!!process.env.BLING_CLIENT_ID&&!!process.env.BLING_CLIENT_SECRET;
export const callbackUrl="https://app.kataluu.com.br/api/billing/account?bling_callback=1";
export function blingAuthorize(clientId:string,state:string){
 const url=new URL("https://bling.com.br/Api/v3/oauth/authorize");
 url.searchParams.set("response_type","code");url.searchParams.set("client_id",clientId);url.searchParams.set("state",state);
 return url.toString();
}
export class BlingTokenError extends Error {
 readonly status: number;
 readonly providerCode?: string;
 retryAt?: string;
 readonly stage: "http" | "transport" | "redirect" | "invalid_response" | "timeout";
 constructor(status: number, providerCode?: string, stage: BlingTokenError["stage"] = "http") {
  super(status===429?"BLING_LIMIT":"BLING_TOKEN");
  this.status=status;
  this.providerCode=providerCode;
  this.stage=stage;
 }
}
export function blingRetryAt(header:string|null, now=Date.now()){
 const value=header?.trim();
 const retryAt=value&&/^\d{1,9}$/.test(value)?now+Number(value)*1000:Date.parse(value??"");
 return new Date(Number.isFinite(retryAt)&&retryAt>now?retryAt:now+3_600_000).toISOString();
}
const oauthErrors = new Set(["invalid_client","invalid_grant","invalid_request","unauthorized_client","unsupported_grant_type","invalid_scope"]);
const tokenSchema=z.object({access_token:z.string().min(1).max(24000),refresh_token:z.string().min(1).max(24000),expires_in:z.number().int().positive().max(86400*31)});
export async function blingToken(grant:"authorization_code"|"refresh_token",value:string,clientId:string,secret:string,request:typeof fetch=fetch){
 if(!value||value.length>24000||!clientId||!secret)throw Error("BLING_TOKEN");
 const body=new URLSearchParams({grant_type:grant,[grant==="authorization_code"?"code":"refresh_token"]:value});
 let response: Response;
 try {
  response=await request(blingApi+"/oauth/token",{method:"POST",redirect:"manual",signal:AbortSignal.timeout(15000),headers:{Authorization:"Basic "+Buffer.from(clientId+":"+secret).toString("base64"),"Content-Type":"application/x-www-form-urlencoded","enable-jwt":"1",Accept:"1.0"},body});
 } catch (error) {
  throw new BlingTokenError(0, undefined, error instanceof Error && error.name==="TimeoutError" ? "timeout" : "transport");
 }
 if(response.status>=300&&response.status<400)throw new BlingTokenError(response.status,undefined,"redirect");
 if(response.status===429){
  const error=new BlingTokenError(429);
  error.retryAt=blingRetryAt(response.headers.get("retry-after"));
  throw error;
 }
 if(!response.ok){
  const payload=await response.json().catch(()=>null);
  const code=payload?.error?.type??payload?.error;
  throw new BlingTokenError(response.status,typeof code==="string"&&oauthErrors.has(code)?code:undefined);
 }
 const token=tokenSchema.safeParse(await response.json().catch(()=>null));
 if(!token.success)throw new BlingTokenError(response.status,undefined,"invalid_response");
 return token.data;
}
const rowSchema=z.object({id:z.number().int().positive().max(Number.MAX_SAFE_INTEGER),nome:z.string().max(1000),codigo:z.string().nullish(),tipo:z.string().nullish(),situacao:z.string().nullish(),formato:z.string().nullish(),preco:z.number()});
export function previewProduct(value:unknown){
 const parsed=rowSchema.safeParse(value);if(!parsed.success)throw Error("BLING_PRODUCT");
 const p=parsed.data,price=Math.round(p.preco*100),name=p.nome.trim(),sku=(p.codigo??"").trim();
 return {id:String(p.id),name:name.slice(0,120),sku:sku.slice(0,120),priceCents:price,
  eligible:p.tipo==="P"&&p.situacao==="A"&&p.formato==="S"&&name.length>0&&name.length<=120&&sku.length>0&&sku.length<=120&&Number.isSafeInteger(price)&&price>=0&&price<=2147483647};
}
export async function blingProducts(access:string,page:number,request:typeof fetch=fetch){
 if(!Number.isInteger(page)||page<1||page>1000)throw Error("BLING_INPUT");
 let response: Response;
 try {
  response=await request(blingApi+"/produtos?pagina="+page+"&limite=50",{redirect:"manual",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+access,"enable-jwt":"1",Accept:"application/json"}});
 } catch {
  console.warn("Bling products request failed",{stage:"transport"});
  throw Error("BLING_PROVIDER");
 }
 if(response.status===429)throw Error("BLING_LIMIT");
 if(response.status===401)throw Error("BLING_RECONNECT");
 if(response.status===403)throw Error("BLING_PRODUCTS_SCOPE");
 if(!response.ok){
  console.warn("Bling products request failed",{stage:"http",status:response.status});
  throw Error("BLING_PROVIDER");
 }
 const data=await response.json().catch(()=>null) as {data?:unknown[]}|null;
 if(!Array.isArray(data?.data)||data.data.length>50){
  console.warn("Bling products request failed",{stage:"invalid_response",status:response.status});
  throw Error("BLING_PROVIDER");
 }
 const items=data.data.map(previewProduct);if(new Set(items.map(p=>p.id)).size!==items.length)throw Error("BLING_PROVIDER");
 return items;
}
