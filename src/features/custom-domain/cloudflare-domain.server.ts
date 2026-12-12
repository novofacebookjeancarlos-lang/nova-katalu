type CfHostname={id:string;hostname:string;status:string;ssl?:{status?:string;validation_records?:{txt_name?:string;txt_value?:string}[]};ownership_verification?:{type?:string;name?:string;value?:string};verification_errors?:string[]};
type Result<T>={success:boolean;result:T;result_info?:{total_pages?:number;total_count?:number}};
export function domainConfig(env:NodeJS.ProcessEnv=process.env){
 if(env.KATALU_CUSTOM_DOMAINS_ENABLED!=="true")return null;
 const zone=env.CF_SAAS_ZONE_ID,target=env.CF_SAAS_CNAME_TARGET?.trim().toLowerCase(),token=env.CF_SAAS_API_TOKEN;
 if(!zone||!/^[a-f0-9]{32}$/i.test(zone)||!target||!/^([a-z0-9-]+\.)+[a-z0-9-]+$/.test(target)||!token)throw Error("Cloudflare for SaaS ainda não configurado.");
 return {zone,target,token};
}
type Config=NonNullable<ReturnType<typeof domainConfig>>;
const hostnameIdPattern=/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
export function cloudflareDomains(config:Config,request:typeof fetch=fetch){
 const api=async<T>(path:string,init?:RequestInit)=>{
  const response=await request("https://api.cloudflare.com/client/v4/zones/"+config.zone+"/custom_hostnames"+path,{
   ...init,headers:{Authorization:"Bearer "+config.token,"Content-Type":"application/json"},signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error("Cloudflare retornou HTTP "+response.status+".");
  const data=await response.json() as Result<T>;
  if(!data.success||data.result==null)throw Error("Cloudflare não confirmou a operação.");
  return data;
 };
 const verify=(item:CfHostname,host:string,id?:string)=>{
  if(!hostnameIdPattern.test(item.id)||item.hostname!==host||(id&&item.id!==id))throw Error("Hostname Cloudflare divergente.");
  return item;
 };
 return {
  async fallbackReady(){const r=await api<{origin:string;status:string}>("/fallback_origin");return r.result.status==="active";},
  async lookup(host:string){
   const r=await api<CfHostname[]>("?hostname="+encodeURIComponent(host)+"&per_page=50");
   if(!Array.isArray(r.result)||r.result_info?.total_pages===undefined||r.result_info.total_pages>1||r.result.length>1)throw Error("Busca de hostname inconclusiva.");
   return r.result[0]?verify(r.result[0],host):null;
  },
  async create(host:string){
   const r=await api<CfHostname>("",{method:"POST",body:JSON.stringify({hostname:host,ssl:{method:"txt",type:"dv",settings:{min_tls_version:"1.2"}}})});
   return verify(r.result,host);
  },
  async get(host:string,id:string){if(!hostnameIdPattern.test(id))throw Error("ID inválido.");return verify((await api<CfHostname>("/"+id)).result,host,id);}
 };
}
type TxtRecord = { name: string; value: string };
type StoredVerification = { ownership?: TxtRecord | null; certificates?: TxtRecord[] };

export function verificationDetails(item: CfHostname, previous: StoredVerification = {}) {
 const ownership=item.ownership_verification;
 const certificates = (item.ssl?.validation_records ?? []).flatMap(record =>
   record.txt_name && record.txt_value ? [{ name: record.txt_name, value: record.txt_value }] : []);
 return {ownership:ownership?.type==="txt"&&ownership.name&&ownership.value?{name:ownership.name,value:ownership.value}:previous.ownership??null,
  certificates:certificates.length ? certificates : previous.certificates ?? [],
  errors:(item.verification_errors??[]).map(e=>e.slice(0,300)).slice(0,10)};
}
