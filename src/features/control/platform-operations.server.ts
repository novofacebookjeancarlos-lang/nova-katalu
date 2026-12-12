import type {SupabaseClient} from "@supabase/supabase-js";
import {adminDb,asaasConfig,asaasEnvironment} from "../../lib/asaas.server";
import {mediaBucketList,mediaStore} from "../../lib/r2.server";
import {assertBillingEnvironment} from "../platform-subscription/billing-environment.server";
import {aggregateR2,catalogMediaKey,parseR2List,unreferencedMedia,type InventoryEntry} from "./r2-inventory";
import {isFeatureVisible} from "../../lib/product-scope.ts";
const reply=(data:object,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
export async function platformOperation(scoped:SupabaseClient,op:"platform_status"|"storage_inventory",cursor?:string){
 if(op==="platform_status"){
  let billing=false,configured=false;
  try{asaasConfig();configured=true;await assertBillingEnvironment(adminDb(),asaasEnvironment());billing=true;}catch{}
  return reply({checkedAt:new Date().toISOString(),checks:[
   {name:"Supabase",enabled:true,configured:true,verified:true,detail:"Autenticação e autorização consultadas com sucesso."},
   {name:"Asaas",enabled:true,configured,verified:billing,detail:"Conferência da configuração e do ambiente no banco; não é teste de transação."},
   {name:"Cloudflare R2",enabled:true,configured:!!mediaStore(),verified:null,detail:"Execute o inventário para testar a leitura real."},
   ...(isFeatureVisible("ai")?[{name:"Katálu IA",enabled:process.env.KATALU_AI_ENABLED==="true",configured:!!process.env.OPENAI_API_KEY,verified:null,detail:"Disponibilidade de modelos na área Gestão de IA."}]:[]),
   {name:"Domínios personalizados",enabled:process.env.KATALU_CUSTOM_DOMAINS_ENABLED==="true",configured:!!(process.env.CF_SAAS_ZONE_ID&&process.env.CF_SAAS_CNAME_TARGET&&process.env.CF_SAAS_API_TOKEN),verified:null,detail:"Consulte DNS e SSL no diagnóstico por loja."},
   ...(isFeatureVisible("google_feed")?[{name:"Google Shopping",enabled:process.env.KATALU_GOOGLE_FEED_ENABLED==="true",configured:!!mediaStore(),verified:null,detail:"Verifique geração e revisão por loja."}]:[]),
   {name:"E-mails transacionais",enabled:process.env.KATALU_UPGRADE_EMAIL_ENABLED==="true",configured:!!(process.env.KATALU_RESEND_API_KEY&&process.env.KATALU_TRANSACTIONAL_FROM),verified:null,detail:"Fila e tentativas no monitoramento."},
   {name:"Integrações comerciais",enabled:process.env.ENABLE_COMMERCE_OAUTH==="true",configured:null,verified:null,detail:"Conexões verificadas individualmente por loja."},
  ]});
 }
 const list=mediaBucketList();
 if(!list)return reply({message:"Armazenamento R2 não configurado."},503);
 try{
  const entries:InventoryEntry[]=[],seen=new Set<string>();let next:string|null=cursor??null,pages=0,complete=false;
  for(let i=0;i<5;i++){
   const params=new URLSearchParams({"list-type":"2",prefix:"vitrina-media/","max-keys":"1000","encoding-type":"url"});
   if(next)params.set("continuation-token",next);
   const res=await list(params);
   if(!res.ok)throw Error("LIST");
   const page=parseR2List(await res.text());pages++;
   for(const item of page.entries){if(seen.has(item.key))throw Error("DUPLICATE");seen.add(item.key);entries.push(item);}
   if(page.next===null){complete=true;break;}
   if(next===page.next)throw Error("CURSOR");
   next=page.next;
  }
  const result=aggregateR2(entries);
  const keys=entries.map(item=>item.key).filter(key=>catalogMediaKey.test(key));
  const referenced=new Set<string>();
  for(let i=0;i<keys.length;i+=1000){
   const {data,error}=await scoped.rpc("control_r2_matches",{object_keys:keys.slice(i,i+1000)});
   if(error||!Array.isArray(data))throw Error("REFERENCES");
   for(const row of data)referenced.add(row.object_key);
  }
  const candidates=aggregateR2(unreferencedMedia(entries,referenced,Date.now()));
  const byGroup=new Map(candidates.groups.map(group=>[group.id,group]));
  const registry=new Map<string,{slug:string;product_urls:number}>();
  const ids=result.groups.map(g=>g.id).filter(id=>id!=="unknown");
  for(let i=0;i<ids.length;i+=500){const {data,error}=await scoped.rpc("control_r2_reference_counts",{shop_ids:ids.slice(i,i+500)});if(error||!Array.isArray(data))throw Error("REGISTRY");for(const row of data)registry.set(row.store_id,row);}
  return reply({checkedAt:new Date().toISOString(),complete,cursor:complete?null:next,pages,objects:result.objects,bytes:result.bytes,rows:result.groups.map(g=>({
   id:g.id,objects:g.objects,bytes:g.bytes,slug:registry.get(g.id)?.slug??null,productUrls:registry.get(g.id)?.product_urls??null,
   candidateObjects:byGroup.get(g.id)?.objects??0,candidateBytes:byGroup.get(g.id)?.bytes??0,
  }))});
 }catch{return reply({message:"Não foi possível concluir a leitura do R2. Confira as credenciais e a permissão de listar objetos. Nenhum objeto foi alterado."},503);}
}
