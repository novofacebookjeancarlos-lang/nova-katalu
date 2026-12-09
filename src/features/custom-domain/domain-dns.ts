import { validStoreSlug } from "../../lib/host-routing.ts";

const label=/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export function normalizeCustomHostname(value:unknown,base:string):string{
 if(typeof value!=="string"||value.length>253)throw Error("Informe o subdomínio www ou loja.");
 const host=value.trim().toLowerCase().replace(/\.$/,"");
 const parts=host.split(".");
 if(parts.length<3||!["www","loja"].includes(parts[0])||parts.some(p=>!label.test(p))
   ||!/[a-z]/.test(parts.at(-1)??"")||host===base||host.endsWith("."+base)
   ||/\.(local|localhost|test|invalid|example|internal|onion)$/.test(host))
   throw Error("Use um subdomínio como www.sualoja.com.br ou loja.sualoja.com.br, sem http, porta ou caminho.");
 if(parts.length===3&&["com.br","net.br","org.br","gov.br","edu.br","co.uk","org.uk","com.au","co.nz"].includes(parts.slice(1).join(".")))
   throw Error("Não é permitido usar o domínio raiz.");
 return host;
}
/** The form accepts a registered domain and explicitly shows the www address.
 * The reservation boundary remains strict; the bare root is never provisioned. */
export function suggestCustomHostname(value:unknown,base:string):string{
 if(typeof value!=="string")throw Error("Informe seu domínio.");
 const host=value.trim().toLowerCase().replace(/\.$/,"");
 if(!host)throw Error("Informe seu domínio.");
 if(/^(www|loja)\./.test(host))return normalizeCustomHostname(host,base);
 return normalizeCustomHostname("www."+host,base);
}
type RecordRow={name:string;type:number;data:string};
type DnsReply={Status:number;Answer?:RecordRow[];Authority?:RecordRow[]};
export type DnsResult={ready:boolean;code:string;message:string;nameservers:string[];observed:string[]};
const name=(s:string)=>s.toLowerCase().replace(/\.$/,"");
export async function checkCustomDns(host:string,target:string,request:typeof fetch=fetch):Promise<DnsResult>{
 const query=async(n:string,type:string)=>{
  const url=new URL("https://cloudflare-dns.com/dns-query");
  url.searchParams.set("name",n);url.searchParams.set("type",type);
  const r=await request(url,{headers:{Accept:"application/dns-json"},signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Error("DNS indisponível.");
  const data=await r.json() as DnsReply;
  if(![0,3].includes(data.Status))throw Error("DNS ainda não pode ser consultado.");
  return data;
 };
 const parent=host.slice(host.indexOf(".")+1);
 const [cn,a,aaaa,ns,ownNs]=await Promise.all([query(host,"CNAME"),query(host,"A"),query(host,"AAAA"),query(parent,"NS"),query(host,"NS")]);
 const exact=(rows:RecordRow[]|undefined,n:string,t:number)=>(rows??[]).filter(x=>name(x.name)===n&&x.type===t).map(x=>name(x.data));
 const nameservers=exact(ns.Answer,parent,2);
 const aliases=exact(cn.Answer,host,5);
 const ips=[...exact(a.Answer,host,1),...exact(aaaa.Answer,host,28)];
 const result=(ready:boolean,code:string,message:string):DnsResult=>({ready,code,message,nameservers,observed:[...aliases,...ips]});
 if(exact(ownNs.Answer,host,2).length)return result(false,"apex","Este nome é uma zona DNS. Use um subdomínio sem delegação própria.");
 if(!nameservers.length)return result(false,"ns","Não foi possível localizar os servidores DNS do domínio informado.");
 if(aliases.length===1&&aliases[0]===name(target)&&!ips.length)return result(true,"ready","CNAME correto.");
 if(aliases.length)return result(false,"wrong_target","O CNAME aponta para outro endereço. Corrija o destino indicado.");
 if(ips.length)return result(false,"address_conflict","Existe um registro A ou AAAA no mesmo nome, ou o proxy oculta o CNAME. Remova o conflito ou use DNS somente.");
 return result(false,"missing","CNAME não encontrado. Adicione o registro e aguarde a propagação.");
}
export type DomainRoute={host:string;slug:string;storeId:string;active:boolean;validUntil:string};
export function routeRecord(value:unknown,host:string):DomainRoute|null{
 if(!value||typeof value!=="object")return null;
 const v=value as DomainRoute;
 if(v.host!==host||!validStoreSlug(v.slug)||typeof v.active!=="boolean"||
   !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v.storeId)||
   !Number.isFinite(Date.parse(v.validUntil)))return null;
 return v;
}
/** Refresh only a known hostname's own route; never use another tenant's snapshot. */
export async function currentDomainRoute(record:DomainRoute,host:string,now:number,read:(storeId:string)=>Promise<unknown>){
 if(record.host!==host)return null;
 if(record.active&&Date.parse(record.validUntil)>now)return record;
 const current=routeRecord(await read(record.storeId),host);
 return current?.storeId===record.storeId&&current.active&&Date.parse(current.validUntil)>now?current:null;
}
export function domainPathAllowed(url:URL,record:DomainRoute,method:string){
 const path=url.pathname,read=method==="GET"||method==="HEAD";
 const storePath="/loja/"+record.slug;
 const productPrefix=storePath+"/produto/";
 if(read&&(path===storePath||path===storePath+"/"||
   (path.startsWith(productPrefix)&&/^[A-Za-z0-9_-]+\/?$/.test(path.slice(productPrefix.length)))))return true;
 if(read&&/^\/(assets|brand|storefront-brands)\/[A-Za-z0-9_./-]+$/.test(path)&&!path.includes(".."))return true;
 if(read&&path==="/api/media")return (url.searchParams.get("key")??"").startsWith("vitrina-media/"+record.storeId+"/");
 if(read&&path==="/api/storefront/status")return url.searchParams.get("slug")===record.slug;
 return method==="POST"&&(path==="/api/storefront/quote"||path==="/api/storefront/checkout"||path==="/api/storefront/catalog-order");
}
