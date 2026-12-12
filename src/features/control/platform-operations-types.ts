export type OpsOverview={generated_at:string;database_bytes:number;accounts:number;stores:number;products:number;orders:number;billing_environment:string;billing_events_24h:number;billing_last_event:string|null;storefront_events_24h:number;storefront_last_event:string|null;payment_overdue:number;email_pending:number;email_retries:number;ai_review:number;domains_pending:number;commerce_connections:number;commerce_expired:number};
export type Checks={checkedAt:string;checks:{name:string;enabled:boolean;configured:boolean|null;verified:boolean|null;detail:string}[]};
export type StorageRow={id:string;slug:string|null;objects:number;bytes:number;productUrls:number|null;candidateObjects:number;candidateBytes:number};
export type StorageInventory={checkedAt:string;complete:boolean;cursor:string|null;pages:number;objects:number;bytes:number;rows:StorageRow[]};
export type OperationAlerts={
 outcomes:{operation:string;outcome:"rejected"|"limited"|"error";count:number}[];
 monthlyQuotaBytes:number;
 quotaWarningCount:number;
 quotaWarnings:{id:string;slug:string;bytes:number}[];
};
export function mergeStoragePages(previous:StorageInventory,next:StorageInventory):StorageInventory{
 const rows=new Map(previous.rows.map(row=>[row.id,row]));
 for(const row of next.rows){
  const old=rows.get(row.id);
  rows.set(row.id,old?{
   ...row,objects:old.objects+row.objects,bytes:old.bytes+row.bytes,
   candidateObjects:old.candidateObjects+row.candidateObjects,candidateBytes:old.candidateBytes+row.candidateBytes,
  }:row);
 }
 return {...next,pages:previous.pages+next.pages,objects:previous.objects+next.objects,bytes:previous.bytes+next.bytes,
  rows:[...rows.values()].sort((a,b)=>b.bytes-a.bytes)};
}
const dollars=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"USD",minimumFractionDigits:3,maximumFractionDigits:4});
export const r2StorageCost=(bytes:number)=>dollars.format(bytes/1_000_000_000*0.015);
export type SupportDetails={id:string;slug:string;name:string;mode:string;onboarding_step:number;published:boolean;suspended:boolean;account_blocked:boolean;access_allowed:boolean;owner_confirmed:boolean;products:number;orders:number;plan:{status:string;paid_until:string|null;monthly_cents:number;environment:string;has_provider:boolean}|null;payments:{amount_cents:number;status:string;due_on:string;observed_at:string}[];connections:{provider:string;environment:string;connected_at:string;expires_at:string}[];domain:{hostname:string;dns_ready:boolean;ssl_status:string;hostname_status:string;last_checked:string|null}|null;feed:{enabled:boolean;status:string;last_synced_at:string|null;revision:number;published_revision:number|null}|null;notes:{id:string;reason:string;occurred_at:string;actor_email:string}[]};
export function bytesLabel(bytes:number){
 if(!Number.isFinite(bytes)||bytes<0)return "—";
 if(bytes<1024)return bytes+" B";
 const units=["KB","MB","GB","TB"];let value=bytes/1024,index=0;
 while(value>=1024&&index<units.length-1){value/=1024;index++;}
 return value.toLocaleString("pt-BR",{maximumFractionDigits:2})+" "+units[index];
}
export const timeLabel=(value:string|null)=>value?new Date(value).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}):"Não registrado";
